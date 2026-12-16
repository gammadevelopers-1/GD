import { randomBytes } from "node:crypto";

import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { getSalesAccess } from "@/data/sales";
import { bookingOrigin } from "@/lib/booking/notify";
import { credentialsConfigured } from "@/lib/credentials/crypto";
import { googleSignInUrl } from "@/lib/google/calendar";
import {
  GOOGLE_STATE_COOKIE,
  calendarUrl,
  connectBack,
} from "@/lib/sales/connect";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const access = await getSalesAccess();
  const origin = (await bookingOrigin()) ?? new URL(request.url).origin;
  const back = connectBack(new URL(request.url).searchParams.get("from"));
  if (!access.setup) return NextResponse.redirect(`${origin}/sales`);
  if (!credentialsConfigured())
    return NextResponse.redirect(calendarUrl(origin, "no-key", back));

  const state = randomBytes(24).toString("base64url");
  const url = googleSignInUrl(`${origin}/api/sales/google/callback`, state);
  if (!url)
    return NextResponse.redirect(calendarUrl(origin, "no-google", back));

  (await cookies()).set(GOOGLE_STATE_COOKIE, `${state}.${back}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https://"),
    path: "/api/sales/google",
    maxAge: 600,
  });
  return NextResponse.redirect(url);
}
