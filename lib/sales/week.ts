import {
  addDays,
  clockOf,
  dayKey,
  isDateKey,
  mondayOf,
  zonedToUtc,
  type Interval,
} from "@/lib/booking/schedule";

export const DAY_MINUTES = 1440;

export function minutesOf(clock: string) {
  const [hour, minute] = clock.split(":").map(Number);
  return hour * 60 + minute;
}

export function clockAt(minutes: number) {
  const wrapped = ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  return `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`;
}

export function hourLabel(hour: number) {
  const twelve = hour % 12 || 12;
  return `${twelve} ${hour < 12 ? "AM" : "PM"}`;
}

export function clockLabel(clock: string) {
  const minutes = minutesOf(clock);
  const hour = Math.floor(minutes / 60);
  const twelve = hour % 12 || 12;
  return `${twelve}:${String(minutes % 60).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

export const pickDay = (value: unknown, today: string) =>
  isDateKey(value) ? value : today;

export const weekOf = (day: string) =>
  Array.from({ length: 7 }, (_, index) => addDays(mondayOf(day), index));

export function weekRange(monday: string, timezone: string, extra = 0) {
  return {
    from: zonedToUtc(
      addDays(monday, -1 - extra),
      "00:00",
      timezone,
    ).toISOString(),
    to: zonedToUtc(addDays(monday, 8 + extra), "00:00", timezone).toISOString(),
  };
}

export const slotAt = (day: string, minutes: number, timezone: string) =>
  zonedToUtc(day, clockAt(minutes), timezone).toISOString();

export type Placed<T extends Interval = Interval> = {
  entry: T;
  top: number;
  end: number;
  column: number;
  columns: number;
};

export function spanOn(item: Interval, day: string, timezone: string) {
  const first = dayKey(item.startsAt, timezone);
  const last = dayKey(new Date(item.endsAt).getTime() - 1, timezone);
  if (first > day || last < day) return null;
  const top = first < day ? 0 : minutesOf(clockOf(item.startsAt, timezone));
  const end =
    last > day
      ? DAY_MINUTES
      : minutesOf(clockOf(item.endsAt, timezone)) || DAY_MINUTES;
  return { top, end: Math.max(end, top + 15) };
}

export function freeOf(busy: Interval[], taken: Interval[]) {
  const left: Interval[] = [];
  for (const block of busy) {
    let pieces = [
      [new Date(block.startsAt).getTime(), new Date(block.endsAt).getTime()],
    ];
    for (const item of taken) {
      const from = new Date(item.startsAt).getTime();
      const to = new Date(item.endsAt).getTime();
      pieces = pieces.flatMap(([start, end]) =>
        to <= start || from >= end
          ? [[start, end]]
          : [
              [start, from],
              [to, end],
            ].filter(([a, b]) => b - a >= 5 * 60_000),
      );
    }
    for (const [start, end] of pieces)
      left.push({
        startsAt: new Date(start).toISOString(),
        endsAt: new Date(end).toISOString(),
      });
  }
  return left;
}

export function placeDay<T extends Interval>(
  entries: T[],
  day: string,
  timezone: string,
) {
  const items: Placed<T>[] = [];
  for (const entry of entries) {
    const span = spanOn(entry, day, timezone);
    if (span) items.push({ entry, ...span, column: 0, columns: 1 });
  }
  items.sort((a, b) => a.top - b.top || b.end - a.end);

  let group: Placed<T>[] = [];
  let groupEnd = -1;
  const lanes: number[] = [];
  const close = () => {
    const columns = Math.max(1, lanes.length);
    for (const item of group) item.columns = columns;
    group = [];
    lanes.length = 0;
  };
  for (const item of items) {
    if (group.length && item.top >= groupEnd) close();
    let lane = lanes.findIndex((end) => end <= item.top);
    if (lane < 0) {
      lane = lanes.length;
      lanes.push(item.end);
    } else lanes[lane] = item.end;
    item.column = lane;
    group.push(item);
    groupEnd = group.length === 1 ? item.end : Math.max(groupEnd, item.end);
  }
  if (group.length) close();
  return items;
}
