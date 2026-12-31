import { NextResponse } from "next/server";

import { getViewer } from "@/data/auth";
import { CV_BUCKET } from "@/lib/hiring/server";
import { isUuid } from "@/lib/projects/validation";
import { signStoragePaths } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { canSee } from "@/lib/team/tabs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const notFound = () => new NextResponse("Not found", { status: 404 });

// Someone's CV, behind a link that works for two minutes. The application is
// read as the person first, so only someone who can see Hiring gets one: the
// bucket itself lets nobody in.
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!isUuid(id)) return notFound();
  const viewer = await getViewer();
  if (!viewer || !canSee(viewer, "hiring")) return notFound();

  const supabase = await createClient();
  const { data } = await supabase
    .from("app_hiring_applications")
    .select("cv_path, cv_name, cv_type")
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
  const response = NextResponse.redirect(target);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
