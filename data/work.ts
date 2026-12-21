import "server-only";

import { createClient } from "@/lib/supabase/server";
import {
  isTaskStatus,
  weekRange,
  type TaskStatus,
  type WorkPerson,
  type WorkProject,
  type WorkTask,
} from "@/lib/work/tasks";

const TASK_COLUMNS =
  "id, number, title, project_id, person_id, task_date, status, description, video_url, links, updated_at, project:app_work_projects(name), person:app_work_people(name)";

type Row = Record<string, unknown>;

function nameOf(value: unknown) {
  const joined = Array.isArray(value) ? value[0] : value;
  return joined && typeof joined === "object" && "name" in joined
    ? String((joined as { name: unknown }).name)
    : null;
}

function toTask(row: Row): WorkTask {
  return {
    id: String(row.id),
    number: Number(row.number),
    title: String(row.title ?? ""),
    projectId: row.project_id ? String(row.project_id) : null,
    projectName: nameOf(row.project),
    personId: row.person_id ? String(row.person_id) : null,
    personName: nameOf(row.person),
    date: String(row.task_date),
    status: isTaskStatus(row.status) ? row.status : "todo",
    description: String(row.description ?? ""),
    videoUrl: row.video_url ? String(row.video_url) : null,
    links: String(row.links ?? ""),
    updatedAt: String(row.updated_at),
  };
}

export async function getWorkPeople(): Promise<WorkPerson[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_work_people")
    .select("id, name")
    .eq("is_active", true)
    .order("sort")
    .order("name");
  return (data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
  }));
}

export async function getWorkProjects(): Promise<WorkProject[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_work_projects")
    .select("id, name")
    .order("name");
  return (data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
  }));
}

export type TaskFilters = {
  week: string | null;
  personId: string | null;
  projectId: string | null;
  status: TaskStatus | null;
  search: string;
};

export async function getTasks(filters: TaskFilters): Promise<WorkTask[]> {
  const supabase = await createClient();
  let query = supabase
    .from("app_work_tasks")
    .select(TASK_COLUMNS)
    .order("task_date", { ascending: false })
    .order("number", { ascending: false })
    .limit(1000);

  const range = filters.week ? weekRange(filters.week) : null;
  if (range) query = query.gte("task_date", range.from).lte("task_date", range.to);
  if (filters.personId) query = query.eq("person_id", filters.personId);
  if (filters.projectId) query = query.eq("project_id", filters.projectId);
  if (filters.status) query = query.eq("status", filters.status);

  const search = filters.search.trim();
  if (search) {
    const number = /^t-?(\d+)$/i.exec(search) ?? /^(\d+)$/.exec(search);
    if (number) query = query.eq("number", Number(number[1]));
    else query = query.ilike("title", `%${search.replace(/[%_\\]/g, "\\$&")}%`);
  }

  const { data } = await query;
  return (data ?? []).map((row) => toTask(row as Row));
}

export async function getTaskByNumber(number: number) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_work_tasks")
    .select(TASK_COLUMNS)
    .eq("number", number)
    .maybeSingle();
  return data ? toTask(data as Row) : null;
}

export async function getProjectTasks(projectId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_work_tasks")
    .select(TASK_COLUMNS)
    .eq("project_id", projectId)
    .order("task_date", { ascending: false })
    .order("number", { ascending: false })
    .limit(200);
  return (data ?? []).map((row) => toTask(row as Row));
}

export async function getWorkProject(id: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_work_projects")
    .select("id, name")
    .eq("id", id)
    .maybeSingle();
  return data ? { id: String(data.id), name: String(data.name) } : null;
}

export type ProjectSecret = {
  id: string;
  key: string;
  updatedAt: string;
  updatedBy: string | null;
};

export async function getProjectSecrets(projectId: string): Promise<ProjectSecret[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("app_work_secret_list", {
    project: projectId,
  });
  return ((data as Row[] | null) ?? []).map((row) => ({
    id: String(row.id),
    key: String(row.key),
    updatedAt: String(row.updated_at),
    updatedBy: row.updated_by ? String(row.updated_by) : null,
  }));
}

export async function getProjectCounts() {
  const supabase = await createClient();
  const [{ data: tasks }, projects] = await Promise.all([
    supabase.from("app_work_tasks").select("project_id, status").limit(5000),
    getWorkProjects(),
  ]);
  const counts = new Map<string, { open: number; done: number }>();
  for (const row of tasks ?? []) {
    if (!row.project_id) continue;
    const entry = counts.get(String(row.project_id)) ?? { open: 0, done: 0 };
    if (row.status === "done") entry.done += 1;
    else entry.open += 1;
    counts.set(String(row.project_id), entry);
  }
  return projects.map((project) => ({
    ...project,
    open: counts.get(project.id)?.open ?? 0,
    done: counts.get(project.id)?.done ?? 0,
  }));
}
