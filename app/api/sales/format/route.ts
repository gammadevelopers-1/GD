import { NextResponse } from "next/server";

import { getSalesAccess } from "@/data/sales";
import { formatterReady, planFormat } from "@/lib/sales/format-ai";
import { ASK_LIMIT, FORMAT_LIMIT, LINE_LIMIT } from "@/lib/sales/format-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const refuse = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

const TOO_LONG =
  "This is too long to format at once. Select a part and format that.";

export async function POST(request: Request) {
  const access = await getSalesAccess();
  if (!access.use) return refuse("You do not have access to Sales.", 401);
  if (!formatterReady())
    return refuse("The formatter is not set up on this site.", 503);

  let body: { lines?: unknown; ask?: unknown } | null = null;
  try {
    body = await request.json();
  } catch {}
  const lines = Array.isArray(body?.lines)
    ? body.lines.filter((line): line is string => typeof line === "string")
    : [];
  const ask = typeof body?.ask === "string" ? body.ask.trim() : "";
  if (!lines.length) return refuse("Nothing to format yet.", 400);
  if (
    lines.length > LINE_LIMIT ||
    lines.reduce((sum, line) => sum + line.length, 0) > FORMAT_LIMIT
  )
    return refuse(TOO_LONG, 413);
  if (ask.length > ASK_LIMIT)
    return refuse(`Keep the request under ${ASK_LIMIT} characters.`, 400);

  const answer = await planFormat(lines, ask);
  return answer.ok
    ? NextResponse.json({ plan: answer.plan })
    : refuse(answer.reason, 502);
}
