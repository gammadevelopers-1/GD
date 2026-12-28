import { isoWeek, weekRange } from "@/lib/work/tasks";

export const PLAN_SPANS = ["quarter", "week", "day"] as const;
export type PlanSpan = (typeof PLAN_SPANS)[number];

export const PLAN_SPAN_LABEL: Record<PlanSpan, string> = {
  quarter: "Quarters",
  week: "Weeks",
  day: "Days",
};

// Shown as a colour, never as a word.
export const PLAN_PRIORITIES = ["", "yellow", "red"] as const;
export type PlanPriority = (typeof PLAN_PRIORITIES)[number];

export type PlanCard = {
  id: string;
  title: string;
  span: PlanSpan;
  // The first day of its quarter or week, or the day itself. null for an idea.
  week: string | null;
  position: number;
  priority: PlanPriority;
  // The card of the week it was made from, when it was put on a day.
  from: string | null;
};

// What a quarter or a week is called.
export type PlanName = { starts: string; name: string };

export const PLAN_TITLE_MAX = 500;
export const PLAN_NAME_MAX = 80;

// Last year to next year, 16 weeks, 3 weeks of days. The board scrolls sideways.
const COLUMNS: Record<PlanSpan, number> = { quarter: 12, week: 16, day: 21 };

const at = (day: string) => new Date(`${day}T12:00:00Z`);
const key = (date: Date) => date.toISOString().slice(0, 10);

export const isPlanSpan = (value: unknown): value is PlanSpan =>
  PLAN_SPANS.includes(value as PlanSpan);

export function shift(span: PlanSpan, start: string, count: number) {
  const date = at(start);
  if (span === "quarter") date.setUTCMonth(date.getUTCMonth() + count * 3);
  else date.setUTCDate(date.getUTCDate() + count * (span === "week" ? 7 : 1));
  return key(date);
}

// The first day of the quarter or week this day is in.
export function startOf(span: PlanSpan, day: string) {
  const date = at(day);
  if (span === "quarter")
    date.setUTCMonth(date.getUTCMonth() - (date.getUTCMonth() % 3), 1);
  if (span === "week")
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() || 7) - 1));
  return key(date);
}

export function isStart(span: PlanSpan, day: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    !Number.isNaN(at(day).getTime()) &&
    key(at(day)) === day &&
    startOf(span, day) === day
  );
}

export type PlanQuery = { view?: string; at?: string; week?: string };

// What the address asks for: ?view=quarter&at=2027-01-01, or an old ?week=2026-W52.
export function readBoard(query: PlanQuery, today: string) {
  const span = isPlanSpan(query.view) ? query.view : "week";
  const now = startOf(span, today);
  const asked =
    query.at && isStart(span, query.at)
      ? query.at
      : span === "week" && query.week
        ? weekRange(query.week)?.from
        : undefined;
  const first = asked ?? now;
  // There is always something before the first one, to scroll back to.
  const start = {
    quarter: `${Number(first.slice(0, 4)) - 1}-01-01`,
    week: shift("week", first, -4),
    day: shift("week", startOf("week", first), -1),
  }[span];
  return {
    span,
    now,
    first,
    columns: Array.from({ length: COLUMNS[span] }, (_, index) =>
      shift(span, start, index),
    ),
  };
}

export const boardHref = (span: PlanSpan, first?: string) =>
  `/planning?view=${span}${first ? `&at=${first}` : ""}`;

const text = (day: string, options: Intl.DateTimeFormatOptions) =>
  at(day)
    .toLocaleDateString("en-GB", { ...options, timeZone: "UTC" })
    .replace("Sept", "Sep");

export function columnName(span: PlanSpan, start: string | null) {
  if (!start) return "Ideas";
  if (span === "quarter") return `Q${Math.ceil(Number(start.slice(5, 7)) / 3)}`;
  if (span === "week") return `Week ${isoWeek(start).week}`;
  return text(start, { weekday: "long" });
}

// "Jan to Mar 2027", "28 Dec to 3 Jan", "28 Dec"
export function columnDays(span: PlanSpan, start: string) {
  if (span === "day") return text(start, { day: "numeric", month: "short" });
  const last = shift("day", shift(span, start, 1), -1);
  if (span === "quarter")
    return `${text(start, { month: "short" })} to ${text(last, { month: "short", year: "numeric" })}`;
  const sameMonth = start.slice(0, 7) === last.slice(0, 7);
  const first = text(
    start,
    sameMonth ? { day: "numeric" } : { day: "numeric", month: "short" },
  );
  return `${first} to ${text(last, { day: "numeric", month: "short" })}`;
}

// "Tuesday, 29 Dec", "Week 1, 4 to 10 Jan", "Q1, Jan to Mar 2027"
export const placeName = (span: PlanSpan, start: string | null) =>
  start
    ? `${columnName(span, start)}, ${columnDays(span, start)}`
    : columnName(span, start);

export const inOrder = (cards: PlanCard[]) =>
  [...cards].sort((a, b) => a.position - b.position);

// Between the cards above and below the place it is dropped on.
export function positionAt(cards: PlanCard[], index: number) {
  const above = cards[index - 1]?.position;
  const below = cards[index]?.position;
  if (above === undefined) return below === undefined ? 0 : below - 1;
  return below === undefined ? above + 1 : (above + below) / 2;
}
