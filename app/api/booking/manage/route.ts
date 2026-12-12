import { NextResponse } from "next/server";

import {
  cancelMeeting,
  endOf,
  getBookingCalendar,
  getMeetingByToken,
  moveMeeting,
  openSlots,
  toPublicMeeting,
} from "@/data/booking";
import { hashIp, rateLimit } from "@/lib/audit/rate-limit";
import {
  badRequest,
  bookingFailure,
  clientIp,
  readInstant,
  readTimezone,
} from "@/lib/booking/http";
import { bookingOrigin, notifyBoth } from "@/lib/booking/notify";
import { isUuid } from "@/lib/projects/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const token = typeof body?.token === "string" ? body.token : "";
  if (!body || !isUuid(token)) return badRequest("That link is not valid.");

  const limit = rateLimit(`booking-manage:${hashIp(clientIp(request))}`);
  if (!limit.allowed)
    return badRequest(
      "That is a lot of changes. Please wait a little and try again.",
      {},
      429,
    );

  const [calendar, found] = await Promise.all([
    getBookingCalendar(token),
    getMeetingByToken(token),
  ]);
  if (!calendar.ok) return bookingFailure(calendar.reason);
  if (!found.ok) return bookingFailure(found.reason);
  if (!found.data) return badRequest("That link is not valid.", {}, 404);

  const { settings } = calendar.data;
  const meeting = found.data;
  const origin = await bookingOrigin();

  if (body.action === "cancel") {
    const reason =
      typeof body.reason === "string" ? body.reason.trim().slice(0, 1000) : "";
    const cancelled = await cancelMeeting({
      id: meeting.id,
      actor: "guest",
      reason,
    });
    if (!cancelled.ok) return bookingFailure(cancelled.reason);

    await notifyBoth("cancelled", {
      meeting: cancelled.data,
      settings,
      origin,
      actor: "guest",
      reason,
    });
    return NextResponse.json({
      ok: true,
      meeting: toPublicMeeting(cancelled.data, settings),
    });
  }

  if (body.action !== "move") return badRequest("Bad request.");

  const startsAt = readInstant(body.startsAt);
  const timezone = readTimezone(body.timezone);
  if (!startsAt || !timezone) return badRequest("Please pick a time.");
  if (startsAt === meeting.startsAt)
    return badRequest("That is already your time. Please pick another one.");
  if (!openSlots(calendar.data).includes(startsAt))
    return bookingFailure("slot_taken");

  const moved = await moveMeeting({
    id: meeting.id,
    startsAt,
    endsAt: endOf(startsAt, settings),
    actor: "guest",
    timezone,
  });
  if (!moved.ok) return bookingFailure(moved.reason);

  await notifyBoth("moved", {
    meeting: moved.data,
    settings,
    origin,
    actor: "guest",
    previousStartsAt: meeting.startsAt,
  });
  return NextResponse.json({
    ok: true,
    meeting: toPublicMeeting(moved.data, settings),
  });
}
