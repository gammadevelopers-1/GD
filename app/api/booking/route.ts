import { NextResponse } from "next/server";

import {
  bookMeeting,
  endOf,
  getBookingCalendar,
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
import { parseAnswers } from "@/lib/booking/questions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body || typeof body !== "object") return badRequest("Bad request.");

  if (typeof body.website === "string" && body.website.trim())
    return badRequest("Something went wrong. Please try again.");

  const ipHash = hashIp(clientIp(request));
  const limit = rateLimit(`booking:${ipHash}`);
  if (!limit.allowed)
    return badRequest(
      "That is a lot of tries. Please wait a little and try again.",
      {},
      429,
    );

  const startsAt = readInstant(body.startsAt);
  const timezone = readTimezone(body.timezone);
  if (!startsAt || !timezone) return badRequest("Please pick a time.");

  const calendar = await getBookingCalendar();
  if (!calendar.ok) return bookingFailure(calendar.reason);

  const parsed = parseAnswers(calendar.data.questions, body.answers);
  if (!parsed.ok)
    return badRequest("Please check your answers.", { errors: parsed.errors });

  if (!openSlots(calendar.data).includes(startsAt))
    return bookingFailure("slot_taken");

  const { settings } = calendar.data;
  const booked = await bookMeeting({
    name: parsed.name,
    email: parsed.email,
    timezone,
    startsAt,
    endsAt: endOf(startsAt, settings),
    answers: parsed.answers,
    ipHash,
  });
  if (!booked.ok) return bookingFailure(booked.reason);

  const emailed = await notifyBoth("booked", {
    meeting: booked.data,
    settings,
    origin: await bookingOrigin(),
    actor: "guest",
  });

  return NextResponse.json({
    ok: true,
    emailed,
    meeting: toPublicMeeting(booked.data, settings),
  });
}
