import { NextResponse } from "next/server";

import { getViewer } from "@/data/auth";
import { getChatPeople } from "@/data/team-chat";
import { isUuid } from "@/lib/projects/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!(await getViewer())) return NextResponse.json([], { status: 401 });
  const body = await request.json().catch(() => null);
  const room =
    body?.room === "team" || isUuid(String(body?.room)) ? body.room : null;
  try {
    return NextResponse.json(await getChatPeople(room, body?.typing === true));
  } catch {
    return NextResponse.json([], { status: 503 });
  }
}
