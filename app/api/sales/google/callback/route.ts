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

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = (await bookingOrigin()) ?? url.origin;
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
