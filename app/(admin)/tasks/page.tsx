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
  weekOptions,
} from "@/lib/work/tasks";

export const metadata: Metadata = { title: "Tasks" };

type Params = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const viewer = await requireViewer();
  const params = await searchParams;

  const today = todayDay();
  const thisWeek = weekKey(today);
  const weekParam = one(params.week);
  const week =
    weekParam === "all"
      ? "all"
      : weekParam && parseWeekKey(weekParam)
        ? weekParam
        : thisWeek;
  const person = isUuid(one(params.person)) ? one(params.person) : "";
  const project = isUuid(one(params.project)) ? one(params.project) : "";
  const status = isTaskStatus(one(params.status)) ? one(params.status) : "";
  const q = one(params.q).slice(0, 100);

  const [tasks, people, projects, accounts] = await Promise.all([
    getTasks({
      week: week === "all" ? null : week,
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
        weeks={weekOptions(today)}
        thisWeek={thisWeek}
        today={today}
        filters={{ week, person, project, status, q }}
        me={people.find((item) => item.profileId === viewer.id)?.id ?? null}
        accounts={accounts}
      />
    </div>
  );
}
