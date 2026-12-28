import "server-only";

import { cache } from "react";

import { getPeopleSettings } from "@/data/attendance";
import { codeOf } from "@/data/work";
import { shiftDay } from "@/lib/attendance/days";
import { chatPhotoUrl } from "@/lib/chat/people";
import { createClient } from "@/lib/supabase/server";
import {
  summary,
  taskTimes,
  type ReportTask,
  type TaskMove,
} from "@/lib/work/report";
import type { ReportTime } from "@/lib/work/report-week";
import { projectLogoUrl } from "@/lib/work/resources";
import { isTaskStatus, type WorkPerson } from "@/lib/work/tasks";

export type PerformanceTask = ReportTask & {
  id: string;
  number: number;
  code: string;
  title: string;
  date: string;
  project: {
    name: string;
    logo: string | null;
    logoDark: string | null;
  } | null;
};

export type PersonPerformance = {
  person: WorkPerson;
  tasks: PerformanceTask[];
  total: ReturnType<typeof summary>;
};

type Row = Record<string, unknown>;

const toMoves = (rows: Row[]): TaskMove[] =>
  rows.flatMap((row) =>
    isTaskStatus(row.to_status)
      ? {
          from: isTaskStatus(row.from_status) ? row.from_status : null,
          to: row.to_status,
          at: String(row.moved_at),
        }
      : [],
  );

// Each person with the tasks dated in the week that starts on this Monday.
// The database only gives the whole team to who may see it, others get themselves.
export async function getPerformance(
  week: string,
  personId?: string,
): Promise<PersonPerformance[]> {
  const supabase = await createClient();
  const [{ data, error }, settings] = await Promise.all([
    supabase.rpc("app_performance", {
      from_day: week,
      to_day: shiftDay(week, 6),
      target: personId ?? null,
    }),
    getPeopleSettings(),
  ]);
  if (error) throw new Error("The report could not be loaded.");
  const { tasks, people } = data as { tasks: Row[]; people: Row[] };
  const now = new Date().toISOString();
  const byPerson = Map.groupBy(tasks, (row) => String(row.person_id));

  return people
    .map((row): PersonPerformance => {
      const id = String(row.id);
      const hours = {
        starts: settings.dayStarts,
        ends: settings.dayEnds,
        workDays: (row.work_days as number[] | null) ?? settings.workDays,
        daysOff: new Set(row.off as string[]),
      };
      const done = (byPerson.get(id) ?? []).flatMap((task) =>
        toTask(task, hours, now),
      );
      return {
        person: {
          id,
          name: String(row.name),
          profileId: row.profile_id ? String(row.profile_id) : null,
          photo: chatPhotoUrl(row.avatar_path),
        },
        tasks: done,
        total: summary(done),
      };
    })
    .sort(
      (a, b) =>
        (b.total.score ?? -1) - (a.total.score ?? -1) ||
        a.person.name.localeCompare(b.person.name),
    );
}

function toTask(
  row: Row,
  hours: Parameters<typeof taskTimes>[1]["hours"],
  now: string,
): PerformanceTask[] {
  const { status } = row;
  if (!isTaskStatus(status)) return [];
  const given = row.expected_hours ? Number(row.expected_hours) : null;
  const project = row.project as Row | null;
  return [
    {
      id: String(row.id),
      number: Number(row.number),
      code: codeOf(row),
      title: String(row.title),
      date: String(row.task_date),
      status,
      given,
      project: project
        ? {
            name: String(project.name),
            logo: projectLogoUrl(project.logo_path),
            logoDark: projectLogoUrl(project.logo_dark_path),
          }
        : null,
      ...taskTimes(toMoves(row.moves as Row[]), { status, given, now, hours }),
    },
  ];
}

export const getReportTime = cache(async (): Promise<ReportTime> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_people_settings")
    .select("report_day, report_time")
    .single();
  if (error) throw new Error("The report settings could not be loaded.");
  return {
    day: Number(data.report_day),
    time: String(data.report_time).slice(0, 5),
  };
});

// The newest report of this person, while it was not opened yet.
export async function getNewReport() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_weekly_reports")
    .select("week, whole, seen_at")
    .order("week", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data && !data.seen_at
    ? { week: String(data.week), whole: Boolean(data.whole) }
    : null;
}
