import "server-only";

import { NextResponse } from "next/server";

import type { BookingFailure } from "@/data/booking";
import { isTimezone } from "@/lib/booking/schedule";

const MESSAGE: Record<BookingFailure, { status: number; error: string }> = {
  not_set_up: { status: 503, error: "Booking is not open yet." },
  slot_taken: {
    status: 409,
    error: "Someone just took that time. Please pick another one.",
  },
  too_many_meetings: {
    status: 409,
    error:
      "You already have meetings booked with this email. Use the link in your confirmation email to move one.",
  },
  not_open: {
    status: 409,
    error: "This meeting can no longer be changed.",
  },
  failed: { status: 502, error: "Something went wrong. Please try again." },
};

export function bookingFailure(reason: BookingFailure) {
  const { status, error } = MESSAGE[reason];
  return NextResponse.json({ ok: false, reason, error }, { status });
}

export function failureText(reason: BookingFailure) {
  return MESSAGE[reason].error;
}

export function badRequest(
  error: string,
  extra: Record<string, unknown> = {},
  status = 400,
) {
  return NextResponse.json({ ok: false, error, ...extra }, { status });
}

export function clientIp(request: Request) {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown"
  );
}

export function readInstant(value: unknown) {
  if (typeof value !== "string") return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}

export function readTimezone(value: unknown) {
  return isTimezone(value) ? value : null;
}
