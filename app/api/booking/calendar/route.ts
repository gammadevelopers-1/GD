import { NextResponse, type NextRequest } from "next/server";

import { getBookingCalendar, toPublicCalendar } from "@/data/booking";
import { bookingFailure } from "@/lib/booking/http";
import { isUuid } from "@/lib/projects/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  const calendar = await getBookingCalendar(
    token && isUuid(token) ? token : undefined,
  );
  if (!calendar.ok) return bookingFailure(calendar.reason);

  return NextResponse.json(
    { ok: true, calendar: toPublicCalendar(calendar.data) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
