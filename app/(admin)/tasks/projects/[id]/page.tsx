import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ProjectHere } from "@/components/admin/work/project-here";
import { TasksScreen } from "@/components/admin/work/tasks-screen";
import { requireTab } from "@/data/auth";
import { getChannelUnread, getTaskUnread } from "@/data/notifications";
import { getClientFiles } from "@/data/client-files";
import { getPayments } from "@/data/client-payments";
import { getClientMeetings } from "@/data/client-meetings";
import { getProjectClients, getProjectSide } from "@/data/project-clients";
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
    ...readTaskFilters(await searchParams),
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
    side,
    meetings,
    shared,
    payments,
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
    getProjectSide(id),
    getClientMeetings(id).catch(() => []),
    getClientFiles(id).catch(() => []),
    owner ? getPayments(id) : null,
  ]);
  if (!project) notFound();
  const today = todayDay();

  return (
    <>
      <ProjectHere id={id} />
      <TasksScreen
        header={{
          project,
          taskCount: total,
          canDelete: owner,
          clients,
          chat: channel
            ? { id: channel, unread: channelUnread[channel] ?? 0 }
            : null,
          meetings:
            side.runs && side.clients.length
              ? {
                  list: meetings,
                  guests: side.clients,
                  people,
                  me: viewer.id,
                  today,
                }
              : null,
          contracts: side.runs,
          payments,
          resources: {
            me: viewer.id,
            files,
            keys,
            links: project.links,
            linkTitles: project.linkTitles,
            shared: side.clients.length
              ? { files: shared, runs: side.runs }
              : null,
          },
        }}
        tasks={tasks}
        unread={unread}
        people={people}
        projects={projects}
        today={today}
        filters={filters}
        me={people.find((item) => item.profileId === viewer.id)?.id ?? null}
        viewer={{ id: viewer.id, owner }}
      />
    </>
  );
}
