import type { Metadata } from "next";

import { TasksScreen } from "@/components/admin/work/tasks-screen";
import { requireViewer } from "@/data/auth";
import {
  getAccounts,
  getTasks,
  getWorkPeople,
  getWorkProjects,
} from "@/data/work";
import { isUuid } from "@/lib/projects/validation";
import {
  isTaskStatus,
  parseWeekKey,
  todayDay,
  weekKey,
  weekRange,
} from "@/lib/work/tasks";

export const metadata: Metadata = { title: "Tasks" };

type Params = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

function day(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))
    ? value
    : null;
}

function readRange(params: Params, today: string) {
  if (one(params.dates) === "all" || one(params.week) === "all") return null;
  const from = day(one(params.from));
  const to = day(one(params.to)) ?? from;
  if (from && to) return from <= to ? { from, to } : { from: to, to: from };
  const week = one(params.week);
  if (week && parseWeekKey(week)) return weekRange(week);
  return weekRange(weekKey(today));
}

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const viewer = await requireViewer();
  const params = await searchParams;

  const today = todayDay();
  const range = readRange(params, today);
  const person = isUuid(one(params.person)) ? one(params.person) : "";
  const project = isUuid(one(params.project)) ? one(params.project) : "";
  const status = isTaskStatus(one(params.status)) ? one(params.status) : "";
  const q = one(params.q).slice(0, 100);

  const [tasks, people, projects, accounts] = await Promise.all([
    getTasks({
      range,
      personId: person || null,
      projectId: project || null,
      status: isTaskStatus(status) ? status : null,
      search: q,
    }),
    getWorkPeople(),
    getWorkProjects(),
    viewer.role === "owner" ? getAccounts() : null,
  ]);

  return (
    <div>
      <TasksScreen
        tasks={tasks}
        people={people}
        projects={projects}
        today={today}
        filters={{ range, person, project, status, q }}
        me={people.find((item) => item.profileId === viewer.id)?.id ?? null}
        viewer={{ id: viewer.id, owner: viewer.role === "owner" }}
        accounts={accounts}
      />
    </div>
  );
}
