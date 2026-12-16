import { NextResponse } from "next/server";

import { getSalesAccess } from "@/data/sales";
import { isSalesPath } from "@/lib/sales/brief";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const access = await getSalesAccess();
  if (!access.use) return NextResponse.json({ urls: {} }, { status: 401 });

  let paths: unknown;
  try {
    paths = (await request.json())?.paths;
  } catch {
    return NextResponse.json({ urls: {} }, { status: 400 });
  }
  const wanted = Array.isArray(paths)
    ? [
        ...new Set(
          paths.filter(
            (path): path is string =>
              typeof path === "string" && isSalesPath(path),
          ),
        ),
      ].slice(0, 40)
    : [];
  if (!wanted.length) return NextResponse.json({ urls: {} });

  const supabase = await createClient();
  const { data } = await supabase.storage
    .from("app-sales-files")
    .createSignedUrls(wanted, 60 * 60);
  const urls: Record<string, string> = {};
  for (const entry of data ?? [])
    if (entry?.path && entry.signedUrl) urls[entry.path] = entry.signedUrl;
  return NextResponse.json({ urls });
}
