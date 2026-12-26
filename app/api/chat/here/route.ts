import { NextResponse } from "next/server";

import { getChatPeople, getChatter } from "@/data/team-chat";
import { roomKind } from "@/lib/chat/messages";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!(await getChatter())) return NextResponse.json([], { status: 401 });
  const body = await request.json().catch(() => null);
  const room = roomKind(String(body?.room)) ? String(body.room) : null;
  try {
    return NextResponse.json(await getChatPeople(room, body?.typing === true));
  } catch {
    return NextResponse.json([], { status: 503 });
  }
}
