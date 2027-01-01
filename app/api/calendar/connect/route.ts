import { randomBytes } from "node:crypto";

import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { getViewer } from "@/data/auth";
import { getClientViewer } from "@/data/portal";
import { bookingOrigin } from "@/lib/booking/notify";
import { credentialsConfigured } from "@/lib/credentials/crypto";
import { googleSignInUrl } from "@/lib/google/calendar";
import {
  CALENDAR_COOKIE_PATH,
  CALENDAR_STATE_COOKIE,
  CALENDAR_STATE_PREFIX,
  calendarBack,
  withResult,
} from "@/lib/hiring/connect";

export const dynamic = "force-dynamic";

// Anyone who interviews connects their own Google Calendar here.
export async function GET(request: Request) {
  const origin = (await bookingOrigin()) ?? new URL(request.url).origin;
  const team = await getViewer();
  const outside = team ? null : await getClientViewer();
  if (!team && !outside) return NextResponse.redirect(`${origin}/login`);
  const back = calendarBack(
    new URL(request.url).searchParams.get("from"),
    Boolean(outside),
  );
  if (!credentialsConfigured())
    return NextResponse.redirect(`${origin}${withResult(back, "no-key")}`);

  const state = `${CALENDAR_STATE_PREFIX}${randomBytes(24).toString("base64url")}`;
  const url = googleSignInUrl(`${origin}/api/sales/google/callback`, state);
  if (!url)
    return NextResponse.redirect(`${origin}${withResult(back, "no-google")}`);

  (await cookies()).set(CALENDAR_STATE_COOKIE, `${state}|${back}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https://"),
    path: CALENDAR_COOKIE_PATH,
    maxAge: 600,
  });
  return NextResponse.redirect(url);
}
