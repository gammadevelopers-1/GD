import type { Metadata } from "next";

import { CalendarScreen } from "@/components/admin/sales/calendar-screen";
import {
  getCalendarWeek,
  getCall,
  getPerson,
  getSalesOptions,
  requireSales,
} from "@/data/sales";
import { isDateKey, mondayOf } from "@/lib/booking/schedule";
import { isUuid } from "@/lib/projects/validation";
import { CONNECT_MESSAGES, type ConnectMessage } from "@/lib/sales/connect";
import { eventId, googleEvents } from "@/lib/sales/google";
import type { GoogleItem } from "@/lib/sales/types";
import { freeOf, weekRange } from "@/lib/sales/week";

export const metadata: Metadata = { title: "Sales calendar" };

export default async function SalesCalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { access } = await requireSales();
  const params = await searchParams;
  const options = await getSalesOptions();
  const { settings, today } = options;
  const day = isDateKey(params.date)
    ? params.date
    : isDateKey(params.week)
      ? params.week
      : today;
  const range = weekRange(mondayOf(day), settings.timezone);

  const [calendar, person, move, google] = await Promise.all([
    getCalendarWeek(range.from, range.to),
    isUuid(params.person ?? "") ? getPerson(params.person as string) : null,
    isUuid(params.move ?? "") ? getCall(params.move as string) : null,
    googleEvents(range.from, range.to),
  ]);

  const ours = new Set(calendar.meetings.map(eventId));
  const outside: GoogleItem[] = [
    ...google.events.filter((event) => !ours.has(event.id)),
    ...freeOf(
      google.busy,
      calendar.meetings.filter((call) => call.status !== "cancelled"),
    ).map((slot, index) => ({
      ...slot,
      id: `busy-${index}`,
      title: "Busy",
      allDay: false,
      free: false,
      link: null,
      meetUrl: null,
      canMove: false,
    })),
  ];
  const now = new Date();
  const result =
    params.google && params.google in CONNECT_MESSAGES
      ? (params.google as ConnectMessage)
      : null;

  return (
    <CalendarScreen
      key={`${params.person ?? ""}${params.move ?? ""}`}
      day={day}
      view={params.view === "day" ? "day" : "week"}
      now={now.getTime()}
      options={options}
      calendar={calendar}
      googleResult={result}
      outside={outside}
      person={person?.person ?? null}
      moving={move?.meeting.status === "booked" ? move.meeting : null}
      canSetUp={access.setup}
    />
  );
}
