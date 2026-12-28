export const TEAM_ZONE = "Asia/Karachi";

export type DayStatus = "present" | "off" | "absent";

export type MarkedDay = {
  day: string;
  status: "present" | "off";
  cameAt: string | null;
  // The time they are available from, on that day.
  expected: string | null;
  // Minutes after that time. 0 is on time, or no time was set.
  lateBy: number;
  note: string | null;
};

export type Totals = {
  since: string | null;
  leaves: number;
  present: number;
  off: number;
  absent: number;
  late: number;
  workDays: number[];
  availableFrom: string | null;
};

export type PeopleSettings = {
  leavesPerYear: number;
  salaryDay: number | null;
  workDays: number[];
  // "10:00", Pakistan time.
  dayStarts: string;
  dayEnds: string;
};

export const WEEK_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const areWorkDays = (days: number[]) =>
  days.length > 0 &&
  days.every((day) => Number.isInteger(day) && day >= 1 && day <= 7);

const at = (day: string) => new Date(`${day}T12:00:00Z`);
const key = (date: Date) => date.toISOString().slice(0, 10);

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: TEAM_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const inMinutes = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
};

export function minutesLate(cameAt: string | null, expected: string | null) {
  if (!cameAt || !expected) return 0;
  return Math.max(
    0,
    inMinutes(clock.format(new Date(cameAt))) - inMinutes(expected),
  );
}

// 25 min, 2 h, 1 h 5 min
export function lateText(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours} h` : "", rest ? `${rest} min` : ""]
    .filter(Boolean)
    .join(" ");
}

export const isoWeekday = (day: string) => at(day).getUTCDay() || 7;

export function readMonth(value: string | undefined, today: string) {
  const now = today.slice(0, 7);
  return value && /^20\d{2}-(0[1-9]|1[0-2])$/.test(value) && value <= now
    ? value
    : now;
}

export function readDay(value: string | undefined, today: string) {
  return value &&
    /^20\d{2}-\d{2}-\d{2}$/.test(value) &&
    value <= today &&
    !Number.isNaN(at(value).getTime()) &&
    key(at(value)) === value
    ? value
    : today;
}

export function shiftDay(day: string, count: number) {
  const date = at(day);
  date.setUTCDate(date.getUTCDate() + count);
  return key(date);
}

export function shiftMonth(month: string, count: number) {
  const date = at(`${month}-01`);
  date.setUTCMonth(date.getUTCMonth() + count);
  return key(date).slice(0, 7);
}

export function lastDay(month: string) {
  const date = at(`${shiftMonth(month, 1)}-01`);
  date.setUTCDate(0);
  return key(date);
}

export function daysOf(month: string) {
  const count = Number(lastDay(month).slice(8));
  return Array.from(
    { length: count },
    (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`,
  );
}

export function dayStatus(
  day: string,
  marked: MarkedDay | undefined,
  {
    since,
    workDays,
    today,
  }: { since: string | null; workDays: number[]; today: string },
): DayStatus | null {
  if (marked) return marked.status;
  return since &&
    day >= since &&
    day < today &&
    workDays.includes(isoWeekday(day))
    ? "absent"
    : null;
}

export function ordinal(day: number) {
  const end =
    day % 100 >= 11 && day % 100 <= 13
      ? "th"
      : (["th", "st", "nd", "rd"][day % 10] ?? "th");
  return `${day}${end}`;
}
