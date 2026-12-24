import type { Metadata } from "next";

import { TasksScreen } from "@/components/admin/work/tasks-screen";
import { requireTab } from "@/data/auth";
import { getTaskUnread } from "@/data/notifications";
import {
  getAccounts,
  getTasks,
  getWorkPeople,
  getWorkProjects,
} from "@/data/work";
import { readTaskFilters, type TaskParams } from "@/lib/work/filters";
import { todayDay, weekKey, weekRange } from "@/lib/work/tasks";

export const metadata: Metadata = { title: "Tasks" };

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<TaskParams>;
}) {
  const viewer = await requireTab("projects");
  const today = todayDay();
  const usual = weekRange(weekKey(today));
  const filters = readTaskFilters(await searchParams, usual);

  const [tasks, people, projects, accounts, unread] = await Promise.all([
    getTasks({
      range: filters.range,
      personId: filters.person || null,
      projectId: filters.project || null,
      status: filters.status || null,
      search: filters.q,
      oldestFirst: true,
    }),
    getWorkPeople(),
    getWorkProjects(),
    viewer.role === "owner" ? getAccounts() : null,
    getTaskUnread(),
  ]);

  return (
    <TasksScreen
      tasks={tasks}
      unread={unread}
      people={people}
      projects={projects}
      today={today}
      usual={usual}
      filters={filters}
      me={people.find((item) => item.profileId === viewer.id)?.id ?? null}
      viewer={{ id: viewer.id, owner: viewer.role === "owner" }}
      accounts={accounts}
    />
  );
}
