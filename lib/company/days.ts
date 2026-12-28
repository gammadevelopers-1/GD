import { lastDay } from "@/lib/attendance/days";

type Days = { from: string; to: string };

const isDay = (day: string | undefined): day is string =>
  /^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(day ?? "") &&
  !Number.isNaN(Date.parse(day!));

// The days in the address. Nothing there is this month, ?from=all is everything.
export function readDays(
  { from, to }: { from?: string; to?: string },
  today: string,
): Days | null {
  if (from === "all") return null;
  if (isDay(from) && isDay(to) && from <= to) return { from, to };
  const month = today.slice(0, 7);
  return { from: `${month}-01`, to: lastDay(month) };
}

export function daysQuery(days: Days | null) {
  return days ? `from=${days.from}&to=${days.to}` : "from=all";
}
