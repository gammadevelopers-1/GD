import {
  addDays,
  isDateKey,
  mondayOf,
  weekdayOf,
  zonedToUtc,
  type Interval,
} from "@/lib/booking/schedule";
import type { Call, SalesSettings } from "@/lib/sales/types";

const MINUTE = 60_000;

export type WeekCell = {
  startsAt: string;
  state: "free" | "busy" | "call" | "past" | "short";
  call: Call | null;
  first: boolean;
};

export type WeekGrid = {
  days: string[];
  clocks: string[];
  cells: WeekCell[][];
};

type Hours = Pick<
  SalesSettings,
  "timezone" | "dayFrom" | "dayTo" | "workDays" | "callMinutes"
>;

const toMinutes = (clock: string) => {
  const [hour, minute] = clock.split(":").map(Number);
  return hour * 60 + minute;
};

export function weekStart(value: unknown, today: string, workDays: number[]) {
  if (isDateKey(value)) return mondayOf(value);
  const monday = mondayOf(today);
  const left = weekDays(monday, workDays).some((day) => day >= today);
  return left ? monday : addDays(monday, 7);
}

export function weekDays(monday: string, workDays: number[]) {
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index)).filter(
    (day) => workDays.includes(weekdayOf(day)),
  );
}

export function weekRange(monday: string, timezone: string) {
  return {
    from: zonedToUtc(monday, "00:00", timezone).toISOString(),
    to: zonedToUtc(addDays(monday, 8), "00:00", timezone).toISOString(),
  };
}

export function buildWeek({
  monday,
  settings,
  calls,
  busy,
  now,
  moving,
}: {
  monday: string;
  settings: Hours;
  calls: Call[];
  busy: Interval[];
  now: number;
  moving?: Interval & { id: string };
}): WeekGrid {
  const step = Math.min(settings.callMinutes, 30);
  const opens = toMinutes(settings.dayFrom);
  const ends = toMinutes(settings.dayTo);
  const closes = ends > opens ? ends : ends + 1440;
  const offsets: number[] = [];
  for (let at = opens; at + step <= closes; at += step) offsets.push(at);

  const days = weekDays(monday, settings.workDays);
  const others = calls.filter((call) => call.id !== moving?.id);
  const blocked = busy.filter(
    (slot) =>
      !(
        moving &&
        new Date(slot.startsAt) >= new Date(moving.startsAt) &&
        new Date(slot.endsAt) <= new Date(moving.endsAt)
      ),
  );
  const hits = (from: number, to: number) => (item: Interval) =>
    new Date(item.startsAt).getTime() < to &&
    new Date(item.endsAt).getTime() > from;

  const at = (day: string, minutes: number) => {
    const wrapped = minutes % 1440;
    const clock = `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`;
    const date = minutes >= 1440 ? addDays(day, 1) : day;
    return zonedToUtc(date, clock, settings.timezone).getTime();
  };

  return {
    days,
    clocks: offsets.map(
      (minutes) =>
        `${String(Math.floor((minutes % 1440) / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`,
    ),
    cells: days.map((day) => {
      const shut = at(day, closes);
      return offsets.map((minutes, index): WeekCell => {
        const start = at(day, minutes);
        const end = start + step * MINUTE;
        const startsAt = new Date(start).toISOString();
        const call = others.find(hits(start, end)) ?? null;
        if (call) {
          const before = index ? at(day, offsets[index - 1]) : null;
          return {
            startsAt,
            state: "call",
            call,
            first:
              before === null || !hits(before, before + step * MINUTE)(call),
          };
        }
        const last = start + settings.callMinutes * MINUTE;
        const state = blocked.some(hits(start, end))
          ? "busy"
          : start <= now
            ? "past"
            : last > shut ||
                others.some(hits(start, last)) ||
                blocked.some(hits(start, last))
              ? "short"
              : "free";
        return { startsAt, state, call: null, first: false };
      });
    }),
  };
}
