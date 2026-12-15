import type { Metadata } from "next";

import { CalendarScreen } from "@/components/admin/sales/calendar-screen";
import {
  getCalendarWeek,
  getCall,
  getPerson,
  getSalesOptions,
  requireSales,
} from "@/data/sales";
import { isUuid } from "@/lib/projects/validation";
import { CONNECT_MESSAGES, type ConnectMessage } from "@/lib/sales/connect";
import { weekRange, weekStart } from "@/lib/sales/week";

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
  const monday = weekStart(params.week, today, settings.workDays);
  const range = weekRange(monday, settings.timezone);

  const [calendar, person, move] = await Promise.all([
    getCalendarWeek(range.from, range.to),
    isUuid(params.person ?? "") ? getPerson(params.person as string) : null,
    isUuid(params.move ?? "") ? getCall(params.move as string) : null,
  ]);

  const slot = new Date(params.slot ?? "");
  const now = new Date();
  const google =
    params.google && params.google in CONNECT_MESSAGES
      ? (params.google as ConnectMessage)
      : null;

  return (
    <CalendarScreen
      monday={monday}
      now={now.getTime()}
      options={options}
      calendar={calendar}
      googleResult={google}
      person={person?.person ?? null}
      moving={move?.meeting.status === "booked" ? move.meeting : null}
      slot={
        Number.isNaN(slot.getTime()) || slot <= now ? null : slot.toISOString()
      }
      canSetUp={access.setup}
    />
  );
}
