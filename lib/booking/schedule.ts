export type HoursWindow = [string, string];
export type WeeklyHours = Record<string, HoursWindow[]>;
export type Interval = { startsAt: string; endsAt: string };

export type ScheduleRules = {
  timezone: string;
  weeklyHours: WeeklyHours;
  daysOff: string[];
  durationMinutes: number;
  stepMinutes: number;
  bufferMinutes: number;
  minNoticeHours: number;
  maxDaysAhead: number;
  isAccepting: boolean;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const pad = (value: number) => String(value).padStart(2, "0");

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(
  locale: string,
  timezone: string,
  options: Intl.DateTimeFormatOptions,
) {
  const key = `${locale}|${timezone}|${JSON.stringify(options)}`;
  let found = formatters.get(key);
  if (!found) {
    found = new Intl.DateTimeFormat(locale, { timeZone: timezone, ...options });
    formatters.set(key, found);
  }
  return found;
}

export function isTimezone(value: unknown): value is string {
  if (typeof value !== "string" || !value) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function isClock(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (/^([01]\d|2[0-3]):[0-5]\d$/.test(value) || value === "24:00")
  );
}

export function isDateKey(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = [match[1], match[2], match[3]].map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function wallParts(at: number, timezone: string) {
  const parts = formatter("en-GB", timezone, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(at));
  const read = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour") % 24,
    minute: read("minute"),
  };
}

function offsetAt(at: number, timezone: string) {
  const wall = wallParts(at, timezone);
  const asUtc = Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
  );
  return asUtc - Math.floor(at / MINUTE) * MINUTE;
}

export function zonedToUtc(date: string, clock: string, timezone: string) {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = clock.split(":").map(Number);
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const first = wall - offsetAt(wall, timezone);
  const second = wall - offsetAt(first, timezone);
  return new Date(second);
}

export function dayKey(at: string | number | Date, timezone: string) {
  const wall = wallParts(new Date(at).getTime(), timezone);
  return `${wall.year}-${pad(wall.month)}-${pad(wall.day)}`;
}

export function clockOf(at: string | number | Date, timezone: string) {
  const wall = wallParts(new Date(at).getTime(), timezone);
  return `${pad(wall.hour)}:${pad(wall.minute)}`;
}

export function addDays(date: string, count: number) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + count))
    .toISOString()
    .slice(0, 10);
}

export function addMonths(date: string, count: number) {
  const [year, month, day] = date.split("-").map(Number);
  const last = new Date(Date.UTC(year, month + count, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + count, Math.min(day, last)))
    .toISOString()
    .slice(0, 10);
}

export function weekdayOf(date: string) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function mondayOf(date: string) {
  return addDays(date, -((weekdayOf(date) + 6) % 7));
}

export function runsOvernight([from, to]: HoursWindow) {
  return to <= from;
}

function overlaps(
  start: number,
  end: number,
  other: Interval,
  bufferMs: number,
) {
  return (
    start < new Date(other.endsAt).getTime() + bufferMs &&
    end + bufferMs > new Date(other.startsAt).getTime()
  );
}

export function listSlots({
  rules,
  busy,
  blocks,
  now,
  ignoreNotice = false,
}: {
  rules: ScheduleRules;
  busy: Interval[];
  blocks: Interval[];
  now: Date;
  ignoreNotice?: boolean;
}) {
  if (!rules.isAccepting && !ignoreNotice) return [];

  const duration = rules.durationMinutes * MINUTE;
  const step = Math.max(5, rules.stepMinutes) * MINUTE;
  const buffer = rules.bufferMinutes * MINUTE;
  const earliest =
    now.getTime() + (ignoreNotice ? 0 : rules.minNoticeHours * HOUR);
  const latest = now.getTime() + rules.maxDaysAhead * DAY;
  const off = new Set(rules.daysOff);
  const found = new Set<number>();
  const today = dayKey(now, rules.timezone);

  for (let offset = -1; offset <= rules.maxDaysAhead + 1; offset += 1) {
    const date = addDays(today, offset);
    if (off.has(date)) continue;

    for (const window of rules.weeklyHours[String(weekdayOf(date))] ?? []) {
      const [from, to] = window;
      const opens = zonedToUtc(date, from, rules.timezone).getTime();
      const closes = zonedToUtc(
        runsOvernight(window) ? addDays(date, 1) : date,
        to,
        rules.timezone,
      ).getTime();

      for (let start = opens; start + duration <= closes; start += step) {
        const end = start + duration;
        if (start < earliest || start > latest) continue;
        if (off.has(dayKey(start, rules.timezone))) continue;
        if (busy.some((item) => overlaps(start, end, item, buffer))) continue;
        if (blocks.some((item) => overlaps(start, end, item, 0))) continue;
        found.add(start);
      }
    }
  }

  return [...found]
    .sort((a, b) => a - b)
    .map((start) => new Date(start).toISOString());
}

export function isInsideHours(
  meeting: Interval,
  rules: ScheduleRules,
  blocks: Interval[],
) {
  const start = new Date(meeting.startsAt).getTime();
  const end = new Date(meeting.endsAt).getTime();
  const date = dayKey(start, rules.timezone);
  if (rules.daysOff.includes(date)) return false;
  if (blocks.some((item) => overlaps(start, end, item, 0))) return false;

  return [addDays(date, -1), date].some((day) => {
    if (rules.daysOff.includes(day)) return false;
    return (rules.weeklyHours[String(weekdayOf(day))] ?? []).some((window) => {
      const opens = zonedToUtc(day, window[0], rules.timezone).getTime();
      const closes = zonedToUtc(
        runsOvernight(window) ? addDays(day, 1) : day,
        window[1],
        rules.timezone,
      ).getTime();
      return start >= opens && end <= closes;
    });
  });
}

export function reminderAt(
  startsAt: string,
  timezone: string,
  reminderTime: string,
) {
  const start = new Date(startsAt).getTime();
  const morning = zonedToUtc(
    dayKey(start, timezone),
    reminderTime,
    timezone,
  ).getTime();
  return new Date(Math.min(morning, start - HOUR));
}

export function reminderDue({
  startsAt,
  timezone,
  scheduledAt,
  reminderTime,
  now,
}: {
  startsAt: string;
  timezone: string;
  scheduledAt: string;
  reminderTime: string;
  now: Date;
}) {
  const at = reminderAt(startsAt, timezone, reminderTime).getTime();
  if (now.getTime() < at) return false;
  if (now.getTime() >= new Date(startsAt).getTime()) return false;
  return at - new Date(scheduledAt).getTime() >= HOUR;
}

export function formatTime(at: string | Date, timezone: string) {
  return formatter("en-US", timezone, {
    hour: "numeric",
    minute: "2-digit",
  })
    .format(new Date(at))
    .replace(/ /g, " ");
}

export function formatRange(meeting: Interval, timezone: string) {
  return `${formatTime(meeting.startsAt, timezone)} to ${formatTime(meeting.endsAt, timezone)}`;
}

export function formatDay(at: string | Date, timezone: string) {
  return formatter("en-GB", timezone, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  })
    .format(new Date(at))
    .replace(/^(\w+),? /, "$1, ");
}

export function formatShortDay(at: string | Date, timezone: string) {
  return formatter("en-GB", timezone, {
    weekday: "short",
    day: "numeric",
    month: "short",
  })
    .format(new Date(at))
    .replace(",", "");
}

export function formatDateKey(
  date: string,
  options: Intl.DateTimeFormatOptions = {
    weekday: "long",
    day: "numeric",
    month: "long",
  },
) {
  return formatter("en-GB", "UTC", options).format(
    new Date(`${date}T12:00:00Z`),
  );
}

export function zoneCity(timezone: string) {
  if (timezone === "UTC" || timezone === "Etc/UTC") return "UTC";
  return (timezone.split("/").pop() ?? timezone).replace(/_/g, " ");
}

export function zoneOffset(at: string | Date, timezone: string) {
  const part = formatter("en-US", timezone, { timeZoneName: "shortOffset" })
    .formatToParts(new Date(at))
    .find((item) => item.type === "timeZoneName")?.value;
  return part ?? "";
}

export function zoneLabel(at: string | Date, timezone: string) {
  const city = zoneCity(timezone);
  return city === "UTC" ? "UTC" : `${city} time (${zoneOffset(at, timezone)})`;
}

export function relativeDay(
  at: string | Date,
  timezone: string,
  now: Date,
): "today" | "tomorrow" | null {
  const key = dayKey(at, timezone);
  const today = dayKey(now, timezone);
  if (key === today) return "today";
  if (key === addDays(today, 1)) return "tomorrow";
  return null;
}
