import { NextResponse } from "next/server";

import { getViewer } from "@/data/auth";
import { COMPANY_FILES_BUCKET, companyFolder } from "@/lib/company/files";
import { createClient } from "@/lib/supabase/server";
import { canSee } from "@/lib/team/tabs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HOUR = 60 * 60;

// A portfolio picture or a company document.
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const path = searchParams.get("path") ?? "";
  const name = searchParams.get("name")?.slice(0, 200);
  const folder = companyFolder(path);
  const viewer = folder ? await getViewer() : null;
  if (!folder || !viewer || !canSee(viewer, folder))
    return new NextResponse("Not found", { status: 404 });

  const supabase = await createClient();
  const { data } = await supabase.storage
    .from(COMPANY_FILES_BUCKET)
    .createSignedUrl(path, HOUR, name ? { download: name } : undefined);
  if (!data?.signedUrl) return new NextResponse("Not found", { status: 404 });

  const response = NextResponse.redirect(data.signedUrl);
  response.headers.set("Cache-Control", `private, max-age=${HOUR - 600}`);
  return response;
}
