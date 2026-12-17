import { NextResponse } from "next/server";

import { getSalesAccess } from "@/data/sales";
import { formatHtml, formatterReady } from "@/lib/sales/format-ai";
import { ASK_LIMIT, FORMAT_LIMIT } from "@/lib/sales/format-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const refuse = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  const access = await getSalesAccess();
  if (!access.use) return refuse("You do not have access to Sales.", 401);
  if (!formatterReady())
    return refuse("The formatter is not set up on this site.", 503);

  let body: { html?: unknown; ask?: unknown } | null = null;
  try {
    body = await request.json();
  } catch {}
  const html = typeof body?.html === "string" ? body.html.trim() : "";
  const ask = typeof body?.ask === "string" ? body.ask.trim() : "";
  if (!html) return refuse("Nothing to format yet.", 400);
  if (html.length > FORMAT_LIMIT)
    return refuse(
      "This is too long to format at once. Select a part and format that.",
      413,
    );
  if (ask.length > ASK_LIMIT)
    return refuse(`Keep the request under ${ASK_LIMIT} characters.`, 400);

  const answer = await formatHtml(html, ask);
  return answer.ok
    ? NextResponse.json({ html: answer.html })
    : refuse(answer.reason, 502);
}
