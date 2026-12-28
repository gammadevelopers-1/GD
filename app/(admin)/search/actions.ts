"use server";

import { requireViewer } from "@/data/auth";
import { searchCompany } from "@/data/company";
import { searchConfidential } from "@/data/office";
import { findPeople, getSalesAccess } from "@/data/sales";
import { getTasks, getWorkProjects } from "@/data/work";
import { canSee } from "@/lib/team/tabs";
import { roleAtCompany } from "@/lib/sales/stages";
import { createClient } from "@/lib/supabase/server";
import { TASK_STATUS_LABEL } from "@/lib/work/tasks";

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
  documents: SearchHit[];
  portfolio: SearchHit[];
  confidential: SearchHit[];
};

const LIMIT = 6;

async function findTeam(query: string, page: string): Promise<SearchHit[]> {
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
    href: `${page}/${row.id}`,
  }));
}

export async function searchPortal(input: string): Promise<SearchResults> {
  const viewer = await requireViewer();
  const query = String(input).trim().slice(0, 80);
  if (!query)
    return {
      projects: [],
      tasks: [],
      leads: [],
      team: [],
      documents: [],
      portfolio: [],
      confidential: [],
    };

  const access = await getSalesAccess();
  const work = canSee(viewer, "projects");
  const [projects, tasks, leads, team, company, secret] = await Promise.all([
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
    access.use ? findPeople(query, null, 0, 8).catch(() => []) : [],
    canSee(viewer, "employees") ? findTeam(query, "/employees") : [],
    searchCompany(query, {
      portfolio: canSee(viewer, "portfolio"),
      documents: canSee(viewer, "documents"),
    }).catch(() => ({ portfolio: [], documents: [] })),
    canSee(viewer, "confidential")
      ? searchConfidential(query).catch(() => [])
      : [],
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
      title: `${task.code} ${task.title}`,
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
    documents: company.documents.map((file) => ({
      id: file.id,
      title: file.title,
      note: file.tags.join(", "),
      href: `/documents?q=${encodeURIComponent(file.title)}`,
    })),
    portfolio: company.portfolio.map((item) => ({
      id: item.id,
      title: item.name,
      note: "",
      href: `/portfolio/${item.id}`,
    })),
    // The link has the title, never the words that were typed.
    confidential: secret.slice(0, LIMIT).map((item) => ({
      id: item.id,
      title: item.title,
      note: item.inValue ? "Found in the value" : item.tags.join(", "),
      href: `/confidential?q=${encodeURIComponent(item.title)}`,
    })),
  };
}
