import "server-only";

import { cache } from "react";
import {
  lastDay,
  minutesLate,
  type MarkedDay,
  type PeopleSettings,
  type Totals,
} from "@/lib/attendance/days";
import { createClient } from "@/lib/supabase/server";

// "10:00:00" becomes "10:00".
const toClock = (time: unknown) => (time ? String(time).slice(0, 5) : null);

export const getPeopleSettings = cache(async (): Promise<PeopleSettings> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_people_settings")
    .select("leaves_per_year, salary_day, work_days, day_starts, day_ends")
    .single();
  if (error) throw new Error("The attendance settings could not be loaded.");
  return {
    leavesPerYear: Number(data.leaves_per_year),
    salaryDay: data.salary_day ? Number(data.salary_day) : null,
    workDays: (data.work_days as number[]).map(Number),
    dayStarts: String(data.day_starts).slice(0, 5),
    dayEnds: String(data.day_ends).slice(0, 5),
  };
});

export async function getTotals(
  from: string,
  to: string,
  profileId?: string,
): Promise<Map<string, Totals>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_attendance_totals", {
    from_day: from,
    to_day: to,
    target: profileId ?? null,
  });
  if (error) throw new Error("The attendance could not be loaded.");
  return new Map(
    (data as Record<string, unknown>[]).map((row) => [
      String(row.profile_id),
      {
        since: row.since ? String(row.since) : null,
        leaves: Number(row.leaves),
        present: Number(row.present),
        off: Number(row.off),
        absent: Number(row.absent),
        late: Number(row.late),
        workDays: (row.work_days as number[]).map(Number),
        availableFrom: toClock(row.available_from),
      },
    ]),
  );
}

const COLUMNS = "profile_id, day, status, came_at, expected_at, note";

function toDay(row: Record<string, unknown>): MarkedDay {
  const status = row.status === "off" ? "off" : "present";
  const cameAt = row.came_at ? String(row.came_at) : null;
  const expected = toClock(row.expected_at);
  return {
    day: String(row.day),
    status,
    cameAt,
    expected,
    lateBy: status === "present" ? minutesLate(cameAt, expected) : 0,
    note: row.note ? String(row.note) : null,
  };
}

export type PersonMonth = {
  days: MarkedDay[];
  month: Totals;
  year: Totals;
  workDays: number[];
};

// Null when this person's attendance is not kept.
export async function getPersonMonth(
  profileId: string,
  month: string,
): Promise<PersonMonth | null> {
  const supabase = await createClient();
  const year = month.slice(0, 4);
  const [inMonth, inYear, marked] = await Promise.all([
    getTotals(`${month}-01`, lastDay(month), profileId),
    getTotals(`${year}-01-01`, `${year}-12-31`, profileId),
    supabase
      .from("app_attendance")
      .select(COLUMNS)
      .eq("profile_id", profileId)
      .gte("day", `${month}-01`)
      .lte("day", lastDay(month)),
  ]);
  if (marked.error) throw new Error("The attendance could not be loaded.");
  const totals = inMonth.get(profileId);
  const yearly = inYear.get(profileId);
  if (!totals || !yearly) return null;
  return {
    days: marked.data.map(toDay),
    month: totals,
    year: yearly,
    workDays: totals.workDays,
  };
}

export async function getMarkedOn(day: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_attendance")
    .select(COLUMNS)
    .eq("day", day);
  if (error) throw new Error("The attendance could not be loaded.");
  return new Map(data.map((row) => [String(row.profile_id), toDay(row)]));
}
