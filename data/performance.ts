import "server-only";

import { getPeopleSettings } from "@/data/attendance";
import type { Viewer } from "@/data/auth";
import { codeOf, getWorkPeople } from "@/data/work";
import { lastDay } from "@/lib/attendance/days";
import { createClient } from "@/lib/supabase/server";
import {
  summary,
  taskTimes,
  type ReportTask,
  type TaskMove,
} from "@/lib/work/report";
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

const COLUMNS =
  "id, number, project_number, title, status, task_date, expected_hours, person_id, person:person_id(name, profile_id), project:project_id(name, code, logo_path, logo_dark_path), moves:app_work_task_moves(id, from_status, to_status, moved_at)";

type Row = Record<string, unknown>;

function toMoves(rows: Row[]): TaskMove[] {
  return [...rows]
    .sort((a, b) => Number(a.id) - Number(b.id))
    .sort(
      (a, b) => Date.parse(String(a.moved_at)) - Date.parse(String(b.moved_at)),
    )
    .flatMap((row) =>
      isTaskStatus(row.to_status)
        ? {
            from: isTaskStatus(row.from_status) ? row.from_status : null,
            to: row.to_status,
            at: String(row.moved_at),
          }
        : [],
    );
}

// Each person with the tasks dated in that month.
export async function getPerformance(
  viewer: Viewer,
  month: string,
  personId?: string,
): Promise<PersonPerformance[]> {
  if (viewer.role !== "owner") return [];
  const supabase = await createClient();
  let query = supabase
    .from("app_work_tasks")
    .select(COLUMNS)
    .not("person_id", "is", null)
    .gte("task_date", `${month}-01`)
    .lte("task_date", lastDay(month))
    .order("task_date", { ascending: false })
    .order("number", { ascending: false });
  if (personId) query = query.eq("person_id", personId);
  const [tasks, off, own, settings, people] = await Promise.all([
    query,
    supabase
      .from("app_attendance")
      .select("profile_id, day")
      .eq("status", "off"),
    supabase
      .from("app_employment_private")
      .select("profile_id, work_days")
      .not("work_days", "is", null),
    getPeopleSettings(),
    getWorkPeople(),
  ]);
  if (tasks.error || off.error || own.error)
    throw new Error("The report could not be loaded.");

  const daysOff = Map.groupBy(off.data, (row) => String(row.profile_id));
  const workDays = new Map(
    own.data.map((row) => [
      String(row.profile_id),
      (row.work_days as number[]).map(Number),
    ]),
  );
  const now = new Date().toISOString();
  const found = new Map<string, PersonPerformance>();

  for (const row of tasks.data as unknown as Row[]) {
    if (!isTaskStatus(row.status)) continue;
    const id = String(row.person_id);
    const own = row.person as Row | null;
    const profileId = own?.profile_id ? String(own.profile_id) : "";
    const given = row.expected_hours ? Number(row.expected_hours) : null;
    const project = row.project as Row | null;
    const entry = found.get(id) ?? {
      person: people.find((person) => person.id === id) ?? {
        id,
        name: String(own?.name ?? ""),
        profileId: profileId || null,
      },
      tasks: [],
      total: summary([]),
    };
    entry.tasks.push({
      id: String(row.id),
      number: Number(row.number),
      code: codeOf(row),
      title: String(row.title),
      date: String(row.task_date),
      status: row.status,
      given,
      project: project
        ? {
            name: String(project.name),
            logo: projectLogoUrl(project.logo_path),
            logoDark: projectLogoUrl(project.logo_dark_path),
          }
        : null,
      ...taskTimes(toMoves(row.moves as Row[]), {
        status: row.status,
        given,
        now,
        hours: {
          starts: settings.dayStarts,
          ends: settings.dayEnds,
          workDays: workDays.get(profileId) ?? settings.workDays,
          daysOff: new Set(
            daysOff.get(profileId)?.map((item) => String(item.day)),
          ),
        },
      }),
    });
    found.set(id, entry);
  }

  return [...found.values()]
    .map((entry) => ({ ...entry, total: summary(entry.tasks) }))
    .sort(
      (a, b) =>
        (b.total.score ?? -1) - (a.total.score ?? -1) ||
        a.person.name.localeCompare(b.person.name),
    );
}
