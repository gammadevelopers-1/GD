import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ProjectHeader } from "@/components/admin/work/project-header";
import { ProjectKeys } from "@/components/admin/work/project-keys";
import { TasksScreen } from "@/components/admin/work/tasks-screen";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { requireTab } from "@/data/auth";
import {
  countProjectTasks,
  getProjectSecrets,
  getTasks,
  getWorkPeople,
  getWorkProject,
  getWorkProjects,
} from "@/data/work";
import { isUuid } from "@/lib/projects/validation";
import { readTaskFilters, type TaskParams } from "@/lib/work/filters";
import { todayDay } from "@/lib/work/tasks";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<TaskParams>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const project = isUuid(id) ? await getWorkProject(id) : null;
  return { title: project?.name ?? "Project" };
}

export default async function WorkProjectPage({ params, searchParams }: Props) {
  const viewer = await requireTab("projects");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const filters = {
    ...readTaskFilters(await searchParams, null),
    project: id,
  };

  const [project, secrets, tasks, total, people, projects] = await Promise.all([
    getWorkProject(id),
    getProjectSecrets(id),
    getTasks({
      range: filters.range,
      personId: filters.person || null,
      projectId: id,
      status: filters.status || null,
      search: filters.q,
      oldestFirst: true,
    }),
    countProjectTasks(id),
    getWorkPeople(),
    getWorkProjects(),
  ]);
  if (!project) notFound();

  return (
    <div className="space-y-4">
      <ProjectHeader
        key={project.name}
        id={project.id}
        name={project.name}
        logo={project.logo}
        logoDark={project.logoDark}
        taskCount={total}
        canDelete={viewer.role === "owner"}
      />

      <Tabs data-sales defaultValue="tasks" className="gap-4">
        <TabsList>
          <TabsTrigger value="tasks" className="px-3">
            Tasks
          </TabsTrigger>
          <TabsTrigger value="keys" className="px-3">
            Keys
          </TabsTrigger>
        </TabsList>
        <TabsContent value="tasks">
          <TasksScreen
            inProject
            tasks={tasks}
            people={people}
            projects={projects}
            today={todayDay()}
            usual={null}
            filters={filters}
            me={people.find((item) => item.profileId === viewer.id)?.id ?? null}
            viewer={{ id: viewer.id, owner: viewer.role === "owner" }}
            accounts={null}
          />
        </TabsContent>
        <TabsContent value="keys">
          <ProjectKeys projectId={project.id} secrets={secrets} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
