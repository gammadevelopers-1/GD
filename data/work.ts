import "server-only";

import {
  previewText,
  type ChatFile,
  type ChatQuote,
  type ChatReaction,
} from "@/lib/chat/messages";
import { chatPhotoUrl } from "@/lib/chat/people";
import { createClient } from "@/lib/supabase/server";
import type { NavProject } from "@/lib/work/project-nav";
import {
  projectLogoUrl,
  type ResourceHome,
  type TaskFile,
  type TaskKey,
} from "@/lib/work/resources";
import {
  TASK_MESSAGES_PAGE,
  isTaskPriority,
  isTaskStatus,
  type Account,
  type TaskMessage,
  type TaskStatus,
  type WorkPerson,
  type WorkProject,
  type WorkTask,
} from "@/lib/work/tasks";

const TASK_COLUMNS =
  "id, number, title, project_id, person_id, manager_id, task_date, status, priority, expected_hours, description, video_url, links, link_titles, created_by, updated_at, project:app_work_projects(name, logo_path, logo_dark_path), person:person_id(name), manager:manager_id(name)";

type Row = Record<string, unknown>;

function nameOf(value: unknown) {
  const joined = Array.isArray(value) ? value[0] : value;
  return joined && typeof joined === "object" && "name" in joined
    ? String((joined as { name: unknown }).name)
    : null;
}

function logoOf(value: unknown, column: "logo_path" | "logo_dark_path") {
  const joined = Array.isArray(value) ? value[0] : value;
  return joined && typeof joined === "object" && column in joined
    ? projectLogoUrl((joined as Record<string, unknown>)[column])
    : null;
}

function titlesOf(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const titles: Record<string, string> = {};
  for (const [link, title] of Object.entries(value)) {
    if (typeof title === "string" && title.trim()) titles[link] = title.trim();
  }
  return titles;
}

function toTask(row: Row): WorkTask {
  return {
    id: String(row.id),
    number: Number(row.number),
    title: String(row.title ?? ""),
    projectId: row.project_id ? String(row.project_id) : null,
    projectName: nameOf(row.project),
    projectLogo: logoOf(row.project, "logo_path"),
    projectLogoDark: logoOf(row.project, "logo_dark_path"),
    personId: row.person_id ? String(row.person_id) : null,
    personName: nameOf(row.person),
    managerId: row.manager_id ? String(row.manager_id) : null,
    managerName: nameOf(row.manager),
    date: String(row.task_date),
    status: isTaskStatus(row.status) ? row.status : "todo",
    priority: isTaskPriority(row.priority) ? row.priority : "medium",
    expectedHours:
      row.expected_hours == null ? null : Number(row.expected_hours),
    description: String(row.description ?? ""),
    videoUrl: row.video_url ? String(row.video_url) : null,
    links: String(row.links ?? ""),
    linkTitles: titlesOf(row.link_titles),
    createdBy: row.created_by ? String(row.created_by) : null,
    updatedAt: String(row.updated_at),
  };
}

export async function getWorkPeople(): Promise<WorkPerson[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("app_work_people_list");
  return ((data as Row[] | null) ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    profileId: row.profile_id ? String(row.profile_id) : null,
    photo: chatPhotoUrl(row.avatar_path),
  }));
}

export async function getWorkProjects(): Promise<WorkProject[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_work_projects")
    .select("id, name, logo_path, logo_dark_path")
    .order("name");
  return (data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    logo: projectLogoUrl(row.logo_path),
    logoDark: projectLogoUrl(row.logo_dark_path),
  }));
}

export type TaskFilters = {
  range: { from: string; to: string } | null;
  personId: string | null;
  projectId: string | null;
  status: TaskStatus | null;
  search: string;
  limit?: number;
  oldestFirst?: boolean;
};

export async function getTasks(filters: TaskFilters): Promise<WorkTask[]> {
  const supabase = await createClient();
  let query = supabase
    .from("app_work_tasks")
    .select(TASK_COLUMNS)
    .order("number", { ascending: false })
    .limit(filters.limit ?? 1000);

  if (filters.range)
    query = query
      .gte("task_date", filters.range.from)
      .lte("task_date", filters.range.to);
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
  const tasks = (data ?? []).map((row) => toTask(row as Row));
  return filters.oldestFirst ? tasks.reverse() : tasks;
}

export const BUSY_DAYS = 7;

// Updates that are work on the task. A new date or person is only planning.
const WORK_UPDATES = [
  "status",
  "description",
  "video",
  "links",
  "files",
  "keys",
];

export type TaskNews = {
  mine: boolean;
  authorName: string;
  text: string;
  createdAt: string;
};
export type BusyTask = { task: WorkTask; news: TaskNews | null };

// Open tasks by what happened on them lately, newest first.
export async function getBusyTasks(viewerId: string) {
  const supabase = await createClient();
  const since = new Date(Date.now() - BUSY_DAYS * 86_400_000).toISOString();
  const lately = () =>
    supabase
      .from("app_work_task_messages")
      .select("task_id, author_id, author_name, body, files, created_at")
      .is("deleted_at", null)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(500);
  const [{ data: rows }, { data: updates }, { data: messages }] =
    await Promise.all([
      supabase
        .from("app_work_tasks")
        .select(TASK_COLUMNS)
        .neq("status", "done")
        .order("number", { ascending: false })
        .limit(500),
      lately().in("activity", WORK_UPDATES),
      lately().is("activity", null),
    ]);

  const newest = (list: Row[] | null) => {
    const byTask = new Map<string, TaskNews>();
    for (const row of list ?? []) {
      const id = String(row.task_id);
      if (byTask.has(id)) continue;
      byTask.set(id, {
        mine: row.author_id === viewerId,
        authorName: String(row.author_name || "Someone"),
        text: previewText({
          body: String(row.body ?? ""),
          files: toFiles(row.files),
        }),
        createdAt: String(row.created_at),
      });
    }
    return byTask;
  };
  const worked = newest(updates);
  const chatted = newest(messages);

  const working: BusyTask[] = [];
  const chatOnly: BusyTask[] = [];
  const quiet: BusyTask[] = [];
  for (const row of rows ?? []) {
    const task = toTask(row as Row);
    const work = worked.get(task.id);
    const chat = chatted.get(task.id);
    if (work || task.status === "in_progress" || task.status === "in_review")
      working.push({ task, news: work ?? null });
    else if (chat) chatOnly.push({ task, news: chat });
    else quiet.push({ task, news: null });
  }
  const byNews = (a: BusyTask, b: BusyTask) =>
    Date.parse(b.news?.createdAt ?? "1970-01-01") -
    Date.parse(a.news?.createdAt ?? "1970-01-01");
  return {
    working: working.sort(byNews),
    chatOnly: chatOnly.sort(byNews),
    quiet,
  };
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

export async function countProjectTasks(projectId: string) {
  const supabase = await createClient();
  const { count } = await supabase
    .from("app_work_tasks")
    .select("id", { count: "exact", head: true })
    .eq("project_id", projectId);
  return count ?? 0;
}

export async function getWorkProject(id: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_work_projects")
    .select("id, name, logo_path, logo_dark_path, links, link_titles")
    .eq("id", id)
    .maybeSingle();
  return data
    ? {
        id: String(data.id),
        name: String(data.name),
        logo: projectLogoUrl(data.logo_path),
        logoDark: projectLogoUrl(data.logo_dark_path),
        links: String(data.links ?? ""),
        linkTitles: titlesOf(data.link_titles),
      }
    : null;
}

export async function getProjectSecrets(projectId: string): Promise<TaskKey[]> {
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

const TASK_FILE_COLUMNS =
  "id, path, name, type, size, width, height, added_by, added_by_name, created_at";

export function toTaskFile(row: Row): TaskFile {
  return {
    id: String(row.id),
    path: String(row.path),
    name: String(row.name),
    type: String(row.type ?? ""),
    size: Number(row.size ?? 0),
    width: row.width == null ? null : Number(row.width),
    height: row.height == null ? null : Number(row.height),
    addedBy: row.added_by ? String(row.added_by) : null,
    addedByName: String(row.added_by_name ?? ""),
    createdAt: String(row.created_at),
  };
}

export async function getFiles({
  kind,
  id,
}: ResourceHome): Promise<TaskFile[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_work_task_files")
    .select(TASK_FILE_COLUMNS)
    .eq(kind === "task" ? "task_id" : "project_id", id)
    .order("created_at")
    .limit(500);
  return ((data as Row[] | null) ?? []).map(toTaskFile);
}

// Only the people on the task (and owners) can list its keys.
export async function getTaskKeys(taskId: string): Promise<TaskKey[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("app_work_task_secret_list", {
    task: taskId,
  });
  return ((data as Row[] | null) ?? []).map((row) => ({
    id: String(row.id),
    key: String(row.key),
    updatedAt: String(row.updated_at),
    updatedBy: row.updated_by ? String(row.updated_by) : null,
  }));
}

// The projects for the sidebar, with this person's visits and pins.
export async function getProjectNav(
  unread: Record<string, number>,
): Promise<NavProject[]> {
  const supabase = await createClient();
  const taskIds = Object.keys(unread);
  const [projects, { data: marks }, { data: tasks }] = await Promise.all([
    getWorkProjects(),
    supabase
      .from("app_work_project_marks")
      .select("project_id, visits, pinned_at"),
    taskIds.length
      ? supabase
          .from("app_work_tasks")
          .select("id, project_id")
          .in("id", taskIds)
      : { data: [] },
  ]);
  const news = new Map<string, number>();
  for (const row of tasks ?? []) {
    const id = String(row.project_id);
    news.set(id, (news.get(id) ?? 0) + (unread[String(row.id)] ?? 0));
  }
  const mine = new Map(
    (marks ?? []).map((row) => [String(row.project_id), row]),
  );
  return projects.map((project) => {
    const mark = mine.get(project.id);
    return {
      ...project,
      unread: news.get(project.id) ?? 0,
      visits: Number(mark?.visits ?? 0),
      pinnedAt: mark?.pinned_at ? String(mark.pinned_at) : null,
    };
  });
}

// unread: new messages by task id. The ones on tasks without a project are loose.
export async function getProjectCounts(unread: Record<string, number>) {
  const supabase = await createClient();
  const [{ data: tasks }, projects] = await Promise.all([
    supabase
      .from("app_work_tasks")
      .select("id, project_id, status")
      .limit(5000),
    getWorkProjects(),
  ]);
  const counts = new Map<
    string,
    { open: number; done: number; unread: number }
  >();
  let loose = 0;
  for (const row of tasks ?? []) {
    const news = unread[String(row.id)] ?? 0;
    if (!row.project_id) {
      loose += news;
      continue;
    }
    const entry = counts.get(String(row.project_id)) ?? {
      open: 0,
      done: 0,
      unread: 0,
    };
    entry.unread += news;
    if (row.status === "done") entry.done += 1;
    else entry.open += 1;
    counts.set(String(row.project_id), entry);
  }
  return {
    loose,
    projects: projects.map((project) => ({
      ...project,
      open: counts.get(project.id)?.open ?? 0,
      done: counts.get(project.id)?.done ?? 0,
      unread: counts.get(project.id)?.unread ?? 0,
    })),
  };
}

export async function getTaskExtraPeople(taskId: string): Promise<string[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_work_task_people")
    .select("person_id")
    .eq("task_id", taskId)
    .order("added_at");
  return (data ?? []).map((row) => String(row.person_id));
}

function toFiles(value: unknown): ChatFile[] {
  return (Array.isArray(value) ? value : []).map((file: Row) => ({
    path: String(file.path),
    name: String(file.name),
    type: String(file.type ?? ""),
    size: Number(file.size ?? 0),
    width: Number(file.width) || null,
    height: Number(file.height) || null,
    duration: Number(file.duration) || null,
    wave: Array.isArray(file.wave) ? file.wave.map(Number) : null,
  }));
}

export function toReactions(value: unknown): ChatReaction[] {
  return (Array.isArray(value) ? value : []).map((item: Row) => ({
    id: String(item.id),
    name: String(item.name ?? "Someone"),
    emoji: String(item.emoji),
  }));
}

function toBase(row: Row): ChatQuote {
  return {
    id: String(row.id),
    authorId: row.author_id ? String(row.author_id) : null,
    authorName: String(row.author_name || "Someone"),
    body: String(row.body ?? ""),
    files: toFiles(row.files),
    deleted: Boolean(row.deleted_at),
  };
}

export function toMessage(row: Row): TaskMessage {
  const reply = Array.isArray(row.reply) ? row.reply[0] : row.reply;
  return {
    ...toBase(row),
    createdAt: String(row.created_at),
    changedAt: String(row.changed_at),
    edited: Boolean(row.edited_at),
    deletedBy: row.deleted_by_name
      ? {
          id: row.deleted_by ? String(row.deleted_by) : null,
          name: String(row.deleted_by_name),
        }
      : null,
    reactions: toReactions(row.reactions),
    reply: reply ? toBase(reply as Row) : null,
    activity: row.activity ? String(row.activity) : null,
  };
}

export const MESSAGE_COLUMNS =
  "id, author_id, author_name, body, files, reactions, deleted_at, deleted_by, deleted_by_name, edited_at, created_at, changed_at, reply:reply_to(id, author_id, author_name, body, files, deleted_at)";

// Task chats also have update lines ("Ghulam changed the status ...").
export const TASK_MESSAGE_COLUMNS =
  "id, author_id, author_name, body, files, reactions, deleted_at, deleted_by, deleted_by_name, edited_at, created_at, changed_at, activity, reply:reply_to(id, author_id, author_name, body, files, deleted_at)";

export async function getTaskMessages(
  taskId: string,
  before?: string,
): Promise<TaskMessage[]> {
  const supabase = await createClient();
  let query = supabase
    .from("app_work_task_messages")
    .select(TASK_MESSAGE_COLUMNS)
    .eq("task_id", taskId)
    .order("created_at", { ascending: false })
    .limit(TASK_MESSAGES_PAGE);
  if (before) query = query.lt("created_at", before);
  const { data, error } = await query;
  if (error && before) throw new Error("Older messages could not be loaded.");
  return (data ?? []).reverse().map((row) => toMessage(row as Row));
}

export async function getAccounts(): Promise<Account[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_profiles")
    .select("id, full_name, display_name")
    .eq("is_active", true)
    .is("archived_at", null)
    .order("full_name");
  return (data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.display_name || row.full_name),
  }));
}
