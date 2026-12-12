import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import {
  claimReminder,
  getBookingCalendar,
  releaseReminder,
  remindersDue,
} from "@/data/booking";
import { badRequest, bookingFailure } from "@/lib/booking/http";
import { bookingOrigin, sendGuestEmail } from "@/lib/booking/notify";
import { notificationsConfigured } from "@/lib/notifications/send";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function secretMatches(provided: string | null) {
  const expected = process.env.NOTIFICATIONS_CRON_SECRET?.trim();
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!secretMatches(request.headers.get("x-notification-secret")))
    return badRequest("Not authorised.", {}, 401);
  if (!notificationsConfigured())
    return badRequest("Email is not set up.", {}, 503);

  const calendar = await getBookingCalendar();
  if (!calendar.ok) return bookingFailure(calendar.reason);

  const { settings } = calendar.data;
  const due = await remindersDue(settings.reminderTime);
  if (!due.ok) return bookingFailure(due.reason);

  const origin = await bookingOrigin();
  let sent = 0;
  let failed = 0;

  for (const meeting of due.data) {
    const claimed = await claimReminder(meeting);
    if (!claimed.ok || !claimed.data) continue;

    const delivered = await sendGuestEmail("reminder", {
      meeting,
      settings,
      origin,
      actor: "host",
    });
    if (delivered) sent += 1;
    else {
      failed += 1;
      await releaseReminder(meeting);
    }
  }

  return NextResponse.json({ ok: true, due: due.data.length, sent, failed });
}
