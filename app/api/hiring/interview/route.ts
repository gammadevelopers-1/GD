import { after, NextResponse } from "next/server";

import {
  bookSlot,
  bookingByToken,
  cancelBooking,
  tellBooked,
  tellCancelled,
} from "@/lib/hiring/booking";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The candidate's own link: book a time, move it, or cancel.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as {
    token?: unknown;
    action?: unknown;
    startsAt?: unknown;
  } | null;
  const token = String(body?.token ?? "");

  if (body?.action === "cancel") {
    const booking = await bookingByToken(token);
    if (!booking)
      return NextResponse.json(
        { ok: false, error: "This interview link is no longer active." },
        { status: 404 },
      );
    if (booking.status !== "cancelled") {
      await cancelBooking(booking, "candidate");
      after(() => tellCancelled(booking, "candidate"));
    }
    return NextResponse.json({ ok: true });
  }

  const result = await bookSlot(token, String(body?.startsAt ?? ""));
  if (!result.ok)
    return NextResponse.json({ ok: false, error: result.error }, { status: 409 });
  after(() => tellBooked(result.booking, result.moved));
  return NextResponse.json({ ok: true });
}
