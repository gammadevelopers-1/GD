import "server-only";

import { cache } from "react";

import { chatPhotoUrl } from "@/lib/chat/people";
import {
  type ClientProject,
  type ClientWork,
  type ProjectClient,
} from "@/lib/clients/work";
import { createClient } from "@/lib/supabase/server";
import { projectLogoUrl } from "@/lib/work/resources";
import { isTaskPriority, isTaskStatus } from "@/lib/work/tasks";

type Row = Record<string, unknown>;

export async function getProjectClients(
  projectId: string,
): Promise<ProjectClient[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_work_project_clients")
    .select(
      "added_at, client:client_id(id, email, full_name, invited_at, activated_at, last_seen_at)",
    )
    .eq("project_id", projectId)
    .order("added_at");
  if (error) throw new Error("The clients could not be loaded.");
  return data.flatMap((row) => {
    const client = row.client as unknown as Row | null;
    return client
      ? {
          id: String(client.id),
          name: String(client.full_name || client.email),
          email: String(client.email),
          passwordSet: Boolean(client.activated_at),
          invitedAt: client.invited_at ? String(client.invited_at) : null,
          lastSeenAt: client.last_seen_at ? String(client.last_seen_at) : null,
        }
      : [];
  });
}

export type ProjectSide = {
  // Books meetings and writes contracts: a Super Admin, whoever made it, or a manager in it.
  runs: boolean;
  clients: { name: string; timezone: string | null }[];
};

export async function getProjectSide(projectId: string): Promise<ProjectSide> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("app_project_side", { home: projectId });
  return (data as ProjectSide | null) ?? { runs: false, clients: [] };
}

const toProject = (row: Row): ClientProject => ({
  id: String(row.id),
  name: String(row.name),
  logo: projectLogoUrl(row.logo_path),
  logoDark: projectLogoUrl(row.logo_dark_path),
});

// What the client sees. The database only gives a client their own projects.
export const getClientWork = cache(async function getClientWork(
  projectId: string | null,
): Promise<ClientWork> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_client_work", {
    target: projectId,
  });
  if (error) throw new Error("The project could not be loaded.");
  const work = data as {
    projects: Row[];
    project: string | null;
    channel: string | null;
    unread: number;
    rooms: Row[];
    timezone: string | null;
    tasks: Row[];
  };
  const projects = work.projects.map(toProject);
  return {
    projects,
    project: projects.find((item) => item.id === work.project) ?? null,
    channelId: work.channel,
    unread: Number(work.unread) || 0,
    rooms: work.rooms.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      unread: Number(row.unread) || 0,
    })),
    timezone: work.timezone || null,
    tasks: work.tasks.flatMap((row) =>
      isTaskStatus(row.status)
        ? {
            id: String(row.id),
            title: String(row.title),
            status: row.status,
            date: String(row.date),
            code: String(row.code ?? ""),
            priority: isTaskPriority(row.priority) ? row.priority : "medium",
            personName: row.person ? String(row.person) : null,
            photo: chatPhotoUrl(row.photo),
          }
        : [],
    ),
  };
});
