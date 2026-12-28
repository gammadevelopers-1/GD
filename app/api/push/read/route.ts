import { after, NextResponse } from "next/server";

import { getLoginId } from "@/data/auth";
import { getChatter } from "@/data/team-chat";
import { pushRead } from "@/lib/notifications/push";
import { isUuid } from "@/lib/projects/validation";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    id?: unknown;
  } | null;
  const id = body?.id;
  if (typeof id !== "string" || !isUuid(id))
    return NextResponse.json({ ok: false }, { status: 400 });

  const viewer = await getChatter();
  if (!viewer) return NextResponse.json({ ok: false }, { status: 401 });
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_mark_notifications_read", {
    target_ids: [id],
  });
  const login = await getLoginId();
  after(() => pushRead(viewer.id, login));
  return NextResponse.json({ ok: !error }, { status: error ? 401 : 200 });
}
