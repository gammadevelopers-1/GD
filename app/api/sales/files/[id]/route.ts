import { NextResponse } from "next/server";

import { getFilePath, getSalesAccess } from "@/data/sales";
import { isUuid } from "@/lib/projects/validation";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const OPENS_IN_BROWSER = /\.(pdf|png|jpe?g|webp|gif)$/i;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const access = await getSalesAccess();
  const path = access.use && isUuid(id) ? await getFilePath(id) : null;
  if (!path) return new NextResponse("Not found", { status: 404 });

  const supabase = await createClient();
  const { data } = await supabase.storage
    .from("app-sales-files")
    .createSignedUrl(path, 60, { download: !OPENS_IN_BROWSER.test(path) });
  if (!data?.signedUrl) return new NextResponse("Not found", { status: 404 });
  return NextResponse.redirect(data.signedUrl);
}
