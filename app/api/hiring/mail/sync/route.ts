import { NextResponse } from "next/server";

import { syncMailbox } from "@/lib/hiring/mailbox";
import { pushNews } from "@/lib/notifications/push";
import { cronAllowed } from "@/lib/notifications/cron";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Every minute (pg_cron "hiring-mail"): new emails with applicants.
export async function POST(request: Request) {
  if (!cronAllowed(request))
    return NextResponse.json({ ok: false }, { status: 401 });
  const result = await syncMailbox();
  if (result.ok && result.added) await pushNews().catch(() => null);
  return NextResponse.json(result);
}
