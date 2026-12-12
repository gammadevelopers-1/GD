import type { NextRequest } from "next/server";

import { getBookingCalendar, getMeetingByToken } from "@/data/booking";
import { manageUrl } from "@/lib/booking/email";
import { buildInvite } from "@/lib/booking/invite";
import { bookingOrigin } from "@/lib/booking/notify";
import { site } from "@/lib/content/site";
import { isUuid } from "@/lib/projects/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  if (!isUuid(token)) return new Response(null, { status: 404 });

  const [calendar, meeting] = await Promise.all([
    getBookingCalendar(),
    getMeetingByToken(token),
  ]);
  if (!calendar.ok || !meeting.ok) return new Response(null, { status: 503 });
  if (!meeting.data || meeting.data.status === "cancelled")
    return new Response(null, { status: 404 });

  const { settings } = calendar.data;
  const invite = buildInvite(
    meeting.data,
    { ...settings, hostEmail: settings.notifyEmails[0] ?? site.email },
    "PUBLISH",
    manageUrl(await bookingOrigin(), token),
  );

  return new Response(invite, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="meeting.ics"',
      "Cache-Control": "no-store",
    },
  });
}
