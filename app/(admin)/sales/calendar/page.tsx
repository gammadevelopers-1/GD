import type { Metadata } from "next";

import { CalendarScreen } from "@/components/admin/sales/calendar-screen";
import {
  getCalendarWeek,
  getCall,
  getPerson,
  getSalesOptions,
  requireSales,
} from "@/data/sales";
import { addDays, isDateKey, mondayOf } from "@/lib/booking/schedule";
import { isUuid } from "@/lib/projects/validation";
import { CONNECT_MESSAGES, type ConnectMessage } from "@/lib/sales/connect";
import { uuidParam } from "@/lib/sales/filters";
import { eventId, googleEvents } from "@/lib/sales/google";
import type { CalendarWeek, GoogleItem } from "@/lib/sales/types";
import { freeOf, weekRange } from "@/lib/sales/week";

export const metadata: Metadata = { title: "Sales calendar" };

type Range = { from: string; to: string };

async function outsideItems(
  range: Range,
  week: Promise<CalendarWeek>,
): Promise<GoogleItem[]> {
  try {
    const [google, calendar] = await Promise.all([
      googleEvents(range.from, range.to),
      week,
    ]);
    const hidden = calendar.hidden ?? [];
    // Someone else's meeting is already in busy, without its name.
    const known = new Set([
      ...calendar.meetings.map(eventId),
      ...hidden.map((slot) => slot.eventId),
    ]);
    return [
      ...google.events.filter((event) => !known.has(event.id)),
      ...freeOf(google.busy, [
        ...calendar.meetings.filter((call) => call.status !== "cancelled"),
        ...hidden,
      ]).map((slot) => ({
        ...slot,
        id: `busy-${slot.startsAt}`,
        title: "Busy",
        allDay: false,
        free: false,
        link: null,
        meetUrl: null,
        canMove: false,
      })),
    ];
  } catch {
    return [];
  }
}

export default async function SalesCalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [{ access }, options, params] = await Promise.all([
    requireSales("use", "sales_calendar"),
    getSalesOptions(),
    searchParams,
  ]);
  const who = access.owner ? uuidParam(params.who) : null;
  const { settings, today } = options;
  const day = isDateKey(params.date)
    ? params.date
    : isDateKey(params.week)
      ? params.week
      : today;
  const monday = mondayOf(day);
  const range = weekRange(monday, settings.timezone, 7);
  const week = getCalendarWeek(range.from, range.to, who);
  const outside = options.google ? outsideItems(range, week) : null;

  const [calendar, person, move] = await Promise.all([
    week,
    isUuid(params.person ?? "") ? getPerson(params.person as string) : null,
    isUuid(params.move ?? "") ? getCall(params.move as string) : null,
  ]);
  const result =
    params.google && params.google in CONNECT_MESSAGES
      ? (params.google as ConnectMessage)
      : null;

  return (
    <CalendarScreen
      key={`${params.person ?? ""}${params.move ?? ""}`}
      day={day}
      view={params.view === "day" ? "day" : "week"}
      first={addDays(monday, -7)}
      last={addDays(monday, 13)}
      now={new Date().getTime()}
      options={options}
      calendar={calendar}
      googleResult={result}
      outside={outside}
      person={person?.person ?? null}
      missed={
        person?.person.flag === "no_show"
          ? (person.meetings.find((call) => call.status === "no_show") ?? null)
          : null
      }
      moving={move?.meeting.status === "booked" ? move.meeting : null}
      canSetUp={access.setup}
      who={who}
      everyone={access.owner}
    />
  );
}
