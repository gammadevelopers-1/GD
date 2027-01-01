import { after, NextResponse } from "next/server";

import { getViewer } from "@/data/auth";
import { getClientViewer } from "@/data/portal";

import { mailAttachment } from "@/lib/hiring/mailbox";
import { isUuid } from "@/lib/projects/validation";
import { noteActivity } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// A file someone attached to an email. Whoever can see the email (the row
// rules decide) can download it.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "";
  const file = url.searchParams.get("file") ?? "";
  if (!isUuid(id) || !file) return new NextResponse("Not found", { status: 404 });

  const supabase = await createClient();
  const { data: mail } = await supabase
    .from("app_hiring_mail")
    .select("gmail_id, attachments, candidate_email")
    .eq("id", id)
    .maybeSingle();
  const found = (
    (mail?.attachments ?? []) as { id: string; name: string; type: string }[]
  ).find((item) => item.id === file);
  if (!mail || !found) return new NextResponse("Not found", { status: 404 });

  const bytes = await mailAttachment(String(mail.gmail_id), found.id);
  if (!bytes)
    return new NextResponse("The file could not be fetched.", { status: 502 });
  const viewer = (await getViewer()) ?? (await getClientViewer());
  if (viewer)
    after(() =>
      noteActivity({
        actor: viewer.id,
        area: "Hiring",
        table: "app_hiring_mail",
        entityId: id,
        label: `${found.name}, sent by ${String(mail.candidate_email)}`,
      }),
    );
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": found.type || "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(found.name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
