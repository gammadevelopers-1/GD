import { NextResponse } from "next/server";

import { getViewer } from "@/data/auth";
import { WORK_FILES_BUCKET, isWorkFilePath } from "@/lib/work/resources";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HOUR = 60 * 60;

// A file on a task's Resources. The bucket's rules decide who can open it.
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const path = searchParams.get("path") ?? "";
  const name = searchParams.get("name")?.slice(0, 200);
  const viewer = isWorkFilePath(path) ? await getViewer() : null;
  if (!viewer) return new NextResponse("Not found", { status: 404 });

  const supabase = await createClient();
  const { data } = await supabase.storage
    .from(WORK_FILES_BUCKET)
    .createSignedUrl(path, HOUR, name ? { download: name } : undefined);
  if (!data?.signedUrl) return new NextResponse("Not found", { status: 404 });

  const response = NextResponse.redirect(data.signedUrl);
  response.headers.set("Cache-Control", `private, max-age=${HOUR - 600}`);
  return response;
}
