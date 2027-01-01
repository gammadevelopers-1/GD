import { cookies } from "next/headers";
import { after, NextResponse } from "next/server";

import { getViewer } from "@/data/auth";
import { getSalesAccess } from "@/data/sales";
import { bookingOrigin } from "@/lib/booking/notify";
import { finishSignIn } from "@/lib/google/calendar";
import {
  GOOGLE_STATE_COOKIE,
  calendarUrl,
  connectBack,
} from "@/lib/sales/connect";
import { saveGoogleLogin, syncCalls } from "@/lib/sales/google";
import { tellSynced } from "@/lib/sales/notify";
import { pushNews } from "@/lib/notifications/push";
import { getClientViewer } from "@/data/portal";
import { saveCalendarLogin } from "@/lib/hiring/calendar";
import {
  CALENDAR_COOKIE_PATH,
  CALENDAR_STATE_COOKIE,
  CALENDAR_STATE_PREFIX,
  MAILBOX_STATE_COOKIE,
  MAILBOX_STATE_PREFIX,
  withResult,
} from "@/lib/hiring/connect";
import { GMAIL_SCOPES } from "@/lib/google/gmail";
import { CAREERS_EMAIL } from "@/lib/hiring/mail";
import { saveMailbox, syncMailbox } from "@/lib/hiring/mailbox";
import { canChange } from "@/lib/team/tabs";

export const dynamic = "force-dynamic";

// Someone connecting their own calendar for interviews (see
// /api/calendar/connect), not the Sales calendar.
async function personalCalendar(url: URL, origin: string) {
  const store = await cookies();
  const [expected, back = "/hiring"] = (
    store.get(CALENDAR_STATE_COOKIE)?.value ?? ""
  ).split("|");
  store.delete({ name: CALENDAR_STATE_COOKIE, path: CALENDAR_COOKIE_PATH });
  const team = await getViewer();
  const outside = team ? null : await getClientViewer();
  const person = team?.id ?? outside?.id;
  if (!person) return NextResponse.redirect(`${origin}/login`);
  const to = (result: string) =>
    NextResponse.redirect(`${origin}${withResult(back, result)}`);
  if (!expected || url.searchParams.get("state") !== expected)
    return to("expired");
  const code = url.searchParams.get("code");
  if (!code) return to("refused");
  try {
    const login = await finishSignIn(
      code,
      `${origin}/api/sales/google/callback`,
    );
    const saved = await saveCalendarLogin({
      person,
      outside: Boolean(outside),
      refreshToken: login.refreshToken,
      email: login.email,
    });
    if (!saved.ok) throw new Error(saved.message);
  } catch (error) {
    console.error("[hiring] calendar connect", error);
    return to("failed");
  }
  return to("connected");
}

// The careers mailbox, connected by whoever runs Hiring. Only that exact
// mailbox is taken, so nobody's own inbox is copied in by mistake.
async function careersMailbox(url: URL, origin: string) {
  const store = await cookies();
  const [expected, back = "/hiring"] = (
    store.get(MAILBOX_STATE_COOKIE)?.value ?? ""
  ).split("|");
  store.delete({ name: MAILBOX_STATE_COOKIE, path: CALENDAR_COOKIE_PATH });
  const viewer = await getViewer();
  if (!viewer) return NextResponse.redirect(`${origin}/login`);
  const to = (result: string) =>
    NextResponse.redirect(
      `${origin}${back}${back.includes("?") ? "&" : "?"}mailbox=${result}`,
    );
  if (!canChange(viewer, "hiring")) return to("refused");
  if (!expected || url.searchParams.get("state") !== expected)
    return to("expired");
  const code = url.searchParams.get("code");
  if (!code) return to("refused");
  try {
    const login = await finishSignIn(
      code,
      `${origin}/api/sales/google/callback`,
      GMAIL_SCOPES,
    );
    if (login.email.toLowerCase() !== CAREERS_EMAIL) return to("wrong-account");
    const saved = await saveMailbox({ ...login, connectedBy: viewer.id });
    if (!saved.ok) throw new Error(saved.message);
  } catch (error) {
    console.error("[hiring] mailbox connect", error);
    return to("failed");
  }
  after(() => syncMailbox().then(() => undefined));
  return to("connected");
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = (await bookingOrigin()) ?? url.origin;
  if (url.searchParams.get("state")?.startsWith(CALENDAR_STATE_PREFIX))
    return personalCalendar(url, origin);
  if (url.searchParams.get("state")?.startsWith(MAILBOX_STATE_PREFIX))
    return careersMailbox(url, origin);
  const [viewer, access, store] = await Promise.all([
    getViewer(),
    getSalesAccess(),
    cookies(),
  ]);
  if (!viewer || !access.setup) return NextResponse.redirect(`${origin}/sales`);

  const [expected, from] = (store.get(GOOGLE_STATE_COOKIE)?.value ?? "").split(
    ".",
  );
  const back = connectBack(from);
  store.delete({ name: GOOGLE_STATE_COOKIE, path: "/api/sales/google" });
  if (!expected || url.searchParams.get("state") !== expected)
    return NextResponse.redirect(calendarUrl(origin, "expired", back));
  const code = url.searchParams.get("code");
  if (!code) return NextResponse.redirect(calendarUrl(origin, "refused", back));

  try {
    const login = await finishSignIn(
      code,
      `${origin}/api/sales/google/callback`,
    );
    const saved = await saveGoogleLogin({ ...login, connectedBy: viewer.id });
    if (!saved.ok) throw new Error(saved.message);
  } catch (error) {
    console.error("[sales] google connect", error);
    return NextResponse.redirect(calendarUrl(origin, "failed", back));
  }

  after(async () => {
    await syncCalls(origin, tellSynced(origin));
    await pushNews();
  });
  return NextResponse.redirect(calendarUrl(origin, "connected", back));
}
