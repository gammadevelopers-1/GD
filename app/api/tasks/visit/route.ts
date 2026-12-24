import { NextResponse } from "next/server";

import { getViewer } from "@/data/auth";
import { isUuid } from "@/lib/projects/validation";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Counts one visit, so the sidebar can show the projects opened most.
export async function POST(request: Request) {
  if (!(await getViewer())) return new NextResponse(null, { status: 401 });
  const body = await request.json().catch(() => null);
  const project = String(body?.project ?? "");
  if (!isUuid(project)) return new NextResponse(null, { status: 400 });
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_work_project_visit", { project });
  return new NextResponse(null, { status: error ? 503 : 204 });
}
