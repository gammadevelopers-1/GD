import { isoWeekday, shiftDay, TEAM_ZONE } from "@/lib/attendance/days";
import { columnDays, startOf } from "@/lib/company/plan";
import { isoWeek, weekKey, weekRange } from "@/lib/work/tasks";

// day: 1 is Monday. time: "21:00", Pakistan time.
export type ReportTime = { day: number; time: string };

export const REPORT_DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: TEAM_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const dayIn = new Intl.DateTimeFormat("en-CA", { timeZone: TEAM_ZONE });

// From Friday on a report is about that week, before Friday about the week before.
// private.report_moment in the database has the same rule.
const weekFor = (day: string) =>
  shiftDay(startOf("week", day), isoWeekday(day) >= 5 ? 0 : -7);

// The newest report that went out, and the next one. A week is its Monday.
export function reportWeeks({ day, time }: ReportTime, now = new Date()) {
  const today = dayIn.format(now);
  const inWeek = shiftDay(startOf("week", today), day - 1);
  const out = inWeek < today || (inWeek === today && time <= clock.format(now));
  const last = out ? inWeek : shiftDay(inWeek, -7);
  const next = shiftDay(last, 7);
  return { last: weekFor(last), next: { day: next, week: weekFor(next) } };
}

// "2026-W52" becomes its Monday. Weeks that did not start yet are left out.
export function readReportWeek(value: string | undefined, today: string) {
  const from = value ? weekRange(value)?.from : undefined;
  return from && from <= today ? from : null;
}

export const reportHref = (week: string, personId?: string) =>
  `/performance${personId ? `/${personId}` : ""}?week=${weekKey(week)}`;

// "21 to 27 Dec", with the year when it is another one.
export function weekDays(week: string, today: string) {
  const { year } = isoWeek(week);
  const text = columnDays("week", week);
  return year === isoWeek(today).year ? text : `${text} ${year}`;
}

export const weekName = (week: string, today: string) =>
  week === startOf("week", today) ? "This week" : `Week ${isoWeek(week).week}`;
