"use server";

import { requireViewer } from "@/data/auth";
import { findPeople, getSalesAccess } from "@/data/sales";
import { getTasks, getWorkProjects } from "@/data/work";
import { canSee } from "@/lib/team/tabs";
import { roleAtCompany } from "@/lib/sales/stages";
import { createClient } from "@/lib/supabase/server";
import { TASK_STATUS_LABEL, taskCode } from "@/lib/work/tasks";

export type SearchHit = {
  id: string;
  title: string;
  note: string;
  href: string;
};

export type SearchResults = {
  projects: SearchHit[];
  tasks: SearchHit[];
  leads: SearchHit[];
  team: SearchHit[];
};

const LIMIT = 6;

async function findTeam(query: string): Promise<SearchHit[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_profiles")
    .select("id, full_name, email")
    .is("archived_at", null)
    .ilike("full_name", `%${query.replace(/[%_\\]/g, "\\$&")}%`)
    .order("full_name")
    .limit(LIMIT);
  return (data ?? []).map((row) => ({
    id: String(row.id),
    title: String(row.full_name),
    note: String(row.email ?? ""),
    href: `/team/${row.id}`,
  }));
}

export async function searchPortal(input: string): Promise<SearchResults> {
  const viewer = await requireViewer();
  const query = String(input).trim().slice(0, 80);
  if (!query) return { projects: [], tasks: [], leads: [], team: [] };

  const access = await getSalesAccess();
  const work = canSee(viewer, "projects");
  const [projects, tasks, leads, team] = await Promise.all([
    work ? getWorkProjects() : [],
    work
      ? getTasks({
          range: null,
          personId: null,
          projectId: null,
          status: null,
          search: query,
          limit: LIMIT,
        })
      : [],
    access.use ? findPeople(query).catch(() => []) : [],
    viewer.role === "owner" ? findTeam(query) : [],
  ]);

  return {
    projects: projects
      .filter((item) => item.name.toLowerCase().includes(query.toLowerCase()))
      .slice(0, LIMIT)
      .map((item) => ({
        id: item.id,
        title: item.name,
        note: "",
        href: `/tasks/projects/${item.id}`,
      })),
    tasks: tasks.map((task) => ({
      id: task.id,
      title: `${taskCode(task.number)} ${task.title}`,
      note: [task.projectName, TASK_STATUS_LABEL[task.status]]
        .filter(Boolean)
        .join(", "),
      href: `/tasks/${task.number}`,
    })),
    leads: leads.slice(0, LIMIT).map((lead) => ({
      id: lead.id,
      title: lead.fullName || lead.linkedinUrl || "No name",
      note: roleAtCompany(lead),
      href: `/sales/people/${lead.id}`,
    })),
    team,
  };
}
