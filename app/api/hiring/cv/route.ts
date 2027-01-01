import { after, NextResponse } from "next/server";

import { getViewer } from "@/data/auth";
import { getClientViewer } from "@/data/portal";
import { CV_BUCKET } from "@/lib/hiring/server";
import { isUuid } from "@/lib/projects/validation";
import { noteActivity, signStoragePaths } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const notFound = () => new NextResponse("Not found", { status: 404 });

// Someone's CV, behind a link that works for two minutes. The application is
// read as the person first, so the row rules decide who gets one: the Hiring
// tab, or a team member or outside account given this campaign. The bucket
// itself lets nobody in.
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!isUuid(id)) return notFound();
  const viewer = (await getViewer()) ?? (await getClientViewer());
  if (!viewer) return notFound();

  const supabase = await createClient();
  const { data } = await supabase
    .from("app_hiring_applications")
    .select("cv_path, cv_name, cv_type, full_name")
    .eq("id", id)
    .maybeSingle();
  if (!data) return notFound();

  const path = String(data.cv_path);
  const signed = (await signStoragePaths(CV_BUCKET, [path], 120))[path];
  if (!signed) return notFound();

  // A PDF opens in the browser; a Word file downloads under its own name.
  const target =
    data.cv_type === "pdf"
      ? signed
      : `${signed}&download=${encodeURIComponent(String(data.cv_name))}`;
  after(() =>
    noteActivity({
      actor: viewer.id,
      area: "Hiring",
      table: "app_hiring_applications",
      entityId: id,
      label: `the CV of ${String(data.full_name)}`,
    }),
  );
  const response = NextResponse.redirect(target);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
