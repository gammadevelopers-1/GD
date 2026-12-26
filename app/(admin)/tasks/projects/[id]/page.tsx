import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ProjectHere } from "@/components/admin/work/project-here";
import { ProjectHeader } from "@/components/admin/work/project-header";
import { TasksScreen } from "@/components/admin/work/tasks-screen";
import { requireTab } from "@/data/auth";
import { getChannelUnread, getTaskUnread } from "@/data/notifications";
import { getProjectClients } from "@/data/project-clients";
import { getProjectChannel } from "@/data/team-chat";
import {
  countProjectTasks,
  getFiles,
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

  const owner = viewer.role === "owner";

  const [
    project,
    keys,
    files,
    tasks,
    total,
    people,
    projects,
    unread,
    clients,
    channel,
    channelUnread,
  ] = await Promise.all([
    getWorkProject(id),
    getProjectSecrets(id),
    getFiles({ kind: "project", id }),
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
    getTaskUnread(),
    owner ? getProjectClients(id) : null,
    getProjectChannel(id),
    getChannelUnread(),
  ]);
  if (!project) notFound();

  return (
    <div className="space-y-4">
      <ProjectHere id={id} />
      <ProjectHeader
        project={project}
        taskCount={total}
        canDelete={owner}
        clients={clients}
        chat={
          channel ? { id: channel, unread: channelUnread[channel] ?? 0 } : null
        }
        resources={{
          me: viewer.id,
          people,
          files,
          keys,
          links: project.links,
          linkTitles: project.linkTitles,
        }}
      />
      <TasksScreen
        inProject
        tasks={tasks}
        unread={unread}
        people={people}
        projects={projects}
        today={todayDay()}
        usual={null}
        filters={filters}
        me={people.find((item) => item.profileId === viewer.id)?.id ?? null}
        viewer={{ id: viewer.id, owner }}
        accounts={null}
      />
    </div>
  );
}
