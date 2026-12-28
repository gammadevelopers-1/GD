import { NextResponse } from "next/server";

import {
  readNews,
  webhookIsReal,
  type WebhookEvent,
} from "@/lib/contracts/boldsign";
import { takeNews } from "@/lib/contracts/signing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  // BoldSign asks once if the address works before it has a secret.
  if (request.headers.get("x-boldsign-event") === "Verification")
    return NextResponse.json({ ok: true });

  const raw = await request.text();
  if (!webhookIsReal(raw, request.headers.get("x-boldsign-signature")))
    return NextResponse.json({ ok: false }, { status: 401 });

  let event: WebhookEvent;
  try {
    event = JSON.parse(raw) as WebhookEvent;
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const document = event.data?.documentId;
  const news = readNews(event.event?.eventType, event.data);
  if (!document || !news) return NextResponse.json({ ok: true });

  try {
    await takeNews(document, news);
    return NextResponse.json({ ok: true });
  } catch (error) {
    // BoldSign sends it again after a 500.
    console.error("[boldsign] webhook", error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
