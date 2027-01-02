import { randomBytes } from "node:crypto";

import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { getViewer } from "@/data/auth";
import { bookingOrigin } from "@/lib/booking/notify";
import { credentialsConfigured } from "@/lib/credentials/crypto";
import { googleSignInUrl } from "@/lib/google/calendar";
import { GMAIL_SCOPES } from "@/lib/google/gmail";
import {
  CALENDAR_COOKIE_PATH,
  MAILBOX_STATE_COOKIE,
  MAILBOX_STATE_PREFIX,
  calendarBack,
  withResult,
} from "@/lib/hiring/connect";
import { CAREERS_EMAIL } from "@/lib/hiring/mail";
import { canChange } from "@/lib/team/tabs";

export const dynamic = "force-dynamic";

// Only whoever runs Hiring connects the careers mailbox.
export async function GET(request: Request) {
  const origin = (await bookingOrigin()) ?? new URL(request.url).origin;
  const viewer = await getViewer();
  if (!viewer) return NextResponse.redirect(`${origin}/login`);
  const back = calendarBack(
    new URL(request.url).searchParams.get("from"),
    false,
  );
  if (!canChange(viewer, "hiring"))
    return NextResponse.redirect(`${origin}${back}`);
  if (!credentialsConfigured())
    return NextResponse.redirect(
      `${origin}${withResult(back, "no-key", "mailbox")}`,
    );

  const state = `${MAILBOX_STATE_PREFIX}${randomBytes(24).toString("base64url")}`;
  const url = googleSignInUrl(
    `${origin}/api/sales/google/callback`,
    state,
    GMAIL_SCOPES,
    CAREERS_EMAIL,
  );
  if (!url)
    return NextResponse.redirect(
      `${origin}${withResult(back, "no-google", "mailbox")}`,
    );

  (await cookies()).set(MAILBOX_STATE_COOKIE, `${state}|${back}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https://"),
    path: CALENDAR_COOKIE_PATH,
    maxAge: 600,
  });
  return NextResponse.redirect(url);
}
