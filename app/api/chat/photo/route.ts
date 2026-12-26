import { NextResponse } from "next/server";

import { getChatter } from "@/data/team-chat";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HOUR = 60 * 60;

export async function GET(request: Request) {
  const path = new URL(request.url).searchParams.get("path") ?? "";
  if (!path || !(await getChatter()))
    return new NextResponse("Not found", { status: 404 });

  const supabase = await createClient();
  const { data } = await supabase.storage
    .from("app-avatars")
    .createSignedUrl(path, HOUR);
  if (!data?.signedUrl) return new NextResponse("Not found", { status: 404 });

  const response = NextResponse.redirect(data.signedUrl);
  response.headers.set("Cache-Control", `private, max-age=${HOUR - 600}`);
  return response;
}
