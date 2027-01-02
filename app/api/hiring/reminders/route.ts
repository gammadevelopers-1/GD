import { NextResponse } from "next/server";

import { bookingByToken, reminderEmail } from "@/lib/hiring/booking";
import { emailCandidate } from "@/lib/hiring/mail";
import { cronAllowed } from "@/lib/notifications/cron";
import { configuredOrigin } from "@/lib/site/origin";
import { adminRpc } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Every few minutes (pg_cron "hiring-reminders"): a reminder email to each
// candidate whose interview starts within three hours.
export async function POST(request: Request) {
  if (!cronAllowed(request))
    return NextResponse.json({ ok: false }, { status: 401 });
  const due = await adminRpc("app_hiring_booking_due", {});
  const tokens =
    due.ok && Array.isArray(due.data) ? (due.data as string[]) : [];
  const origin = configuredOrigin() ?? "";
  let sent = 0;
  for (const token of tokens) {
    const booking = await bookingByToken(token);
    if (!booking || booking.status !== "booked") continue;
    const claimed = await adminRpc("app_hiring_booking_reminded", {
      booking: booking.id,
    });
    if (!claimed.ok || claimed.data !== true) continue;
    const mail = reminderEmail(booking, origin);
    const result = await emailCandidate({
      to: booking.candidateEmail,
      fromName: booking.senderName,
      ...mail,
    });
    if (result.sent) sent += 1;
  }
  return NextResponse.json({ ok: true, due: tokens.length, sent });
}
