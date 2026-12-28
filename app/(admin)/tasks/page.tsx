import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { TasksScreen } from "@/components/admin/work/tasks-screen";
import { requireTab } from "@/data/auth";
import { getTaskUnread } from "@/data/notifications";
import {
  countProjectTasks,
  getTasks,
  getWorkPeople,
  getWorkProjects,
} from "@/data/work";
import { readTaskFilters, type TaskParams } from "@/lib/work/filters";
import { NO_PROJECT, todayDay } from "@/lib/work/tasks";

export const metadata: Metadata = { title: "No project" };

// Tasks that are in no project, like the ones a deleted project leaves behind.
export default async function LooseTasksPage({
  searchParams,
}: {
  searchParams: Promise<TaskParams>;
}) {
  const viewer = await requireTab("projects");
  const filters = {
    ...readTaskFilters(await searchParams),
    project: NO_PROJECT,
  };

  const [tasks, total, people, projects, unread] = await Promise.all([
    getTasks({
      range: filters.range,
      personId: filters.person || null,
      projectId: NO_PROJECT,
      status: filters.status || null,
      search: filters.q,
      oldestFirst: true,
    }),
    countProjectTasks(null),
    getWorkPeople(),
    getWorkProjects(),
    getTaskUnread(),
  ]);
  if (!total) redirect("/tasks/projects");

  return (
    <TasksScreen
      header={null}
      tasks={tasks}
      unread={unread}
      people={people}
      projects={projects}
      today={todayDay()}
      filters={filters}
      me={people.find((item) => item.profileId === viewer.id)?.id ?? null}
      viewer={{ id: viewer.id, owner: viewer.role === "owner" }}
    />
  );
}
