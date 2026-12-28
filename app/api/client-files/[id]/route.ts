import { NextResponse } from "next/server";

import { getChatter } from "@/data/team-chat";
import { CLIENT_FILES_BUCKET } from "@/lib/clients/files";
import { isUuid } from "@/lib/projects/validation";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HOUR = 60 * 60;

type Props = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Props) {
  const missing = () => new NextResponse("Not found", { status: 404 });
  const { id } = await params;
  if (!isUuid(id) || !(await getChatter())) return missing();

  const supabase = await createClient();
  const { data: file } = await supabase
    .from("app_client_files")
    .select("path, name")
    .eq("id", id)
    .maybeSingle();
  if (!file) return missing();
  const download = new URL(request.url).searchParams.has("download");
  const { data } = await supabase.storage
    .from(CLIENT_FILES_BUCKET)
    .createSignedUrl(
      file.path,
      HOUR,
      download ? { download: file.name } : undefined,
    );
  if (!data?.signedUrl) return missing();

  const response = NextResponse.redirect(data.signedUrl);
  response.headers.set("Cache-Control", `private, max-age=${HOUR - 600}`);
  return response;
}
