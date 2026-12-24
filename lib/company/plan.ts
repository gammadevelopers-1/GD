import { isoWeek, weekRange } from "@/lib/work/tasks";

export type PlanCard = {
  id: string;
  title: string;
  // The Monday of its week, null for an idea.
  week: string | null;
  position: number;
};

export const PLAN_TITLE_MAX = 500;
const WEEKS_SHOWN = 4;

const at = (day: string) => new Date(`${day}T12:00:00Z`);
const key = (date: Date) => date.toISOString().slice(0, 10);

export function shiftWeek(monday: string, count: number) {
  const date = at(monday);
  date.setUTCDate(date.getUTCDate() + count * 7);
  return key(date);
}

export function mondayOf(day: string) {
  const date = at(day);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() || 7) - 1));
  return key(date);
}

export function isMonday(day: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    !Number.isNaN(at(day).getTime()) &&
    key(at(day)) === day &&
    at(day).getUTCDay() === 1
  );
}

// The first week on the board, from ?week=2026-W52.
export function readWeek(value: string | undefined, today: string) {
  return (value && weekRange(value)?.from) || mondayOf(today);
}

export const boardWeeks = (first: string) =>
  Array.from({ length: WEEKS_SHOWN }, (_, index) => shiftWeek(first, index));

export const weekNumber = (monday: string) => isoWeek(monday).week;

// "21 to 27 Dec", "28 Dec to 3 Jan"
export function weekDays(monday: string) {
  const first = at(monday);
  const last = at(shiftWeek(monday, 1));
  last.setUTCDate(last.getUTCDate() - 1);
  const month = (date: Date) =>
    date.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
  const start =
    month(first) === month(last)
      ? first.getUTCDate()
      : `${first.getUTCDate()} ${month(first)}`;
  return `${start} to ${last.getUTCDate()} ${month(last)}`;
}

export const inOrder = (cards: PlanCard[]) =>
  [...cards].sort((a, b) => a.position - b.position);

// Between the cards above and below the place it is dropped on.
export function positionAt(cards: PlanCard[], index: number) {
  const above = cards[index - 1]?.position;
  const below = cards[index]?.position;
  if (above === undefined) return below === undefined ? 0 : below - 1;
  return below === undefined ? above + 1 : (above + below) / 2;
}
