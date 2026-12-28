"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import {
  getViewer,
  mayChange,
  requireRole,
  requireViewer,
  VIEW_ONLY,
} from "@/data/auth";
import { getSharedFiles } from "@/data/client-files";
import { projectChatFiles } from "@/data/team-chat";
import {
  codeOf,
  getTaskMessages,
  TASK_MESSAGE_COLUMNS,
  getFiles,
  getTaskExtraPeople,
  toMessage,
} from "@/data/work";
import {
  CHAT_BUCKET,
  cleanDraft,
  pollFrom,
  type ChatDraft,
  type ChatFile,
} from "@/lib/chat/messages";
import { CLIENT_FILES_BUCKET } from "@/lib/clients/files";
import { TOO_BIG, UPLOAD_MAX } from "@/lib/files/limit";
import { pushNews } from "@/lib/notifications/push";
import { removeStoragePaths } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/projects/validation";
import {
  WORK_FILES_AT_ONCE,
  cleanTitles,
  WORK_FILES_BUCKET,
  WORK_LOGOS_BUCKET,
  WORK_LOGO_MAX,
  isProjectLogoPath,
  isWorkFilePath,
  projectLogoUrl,
  type ResourceHome,
  type TaskFile,
} from "@/lib/work/resources";
import {
  TASK_MESSAGES_PAGE,
  cleanProjectCode,
  isProjectCode,
  isTaskPriority,
  isTaskStatus,
  readHours,
  type TaskMessage,
  type TaskPriority,
  type TaskStatus,
} from "@/lib/work/tasks";

export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : { data: T }))
  | { ok: false; error: string };

// They may not see that project, so it says how to get to it.
const NAME_TAKEN =
  "There is already a project with that name. If you can't see it, ask for a task in it.";

const CODE_RULE =
  "A task ID is 1 to 6 letters or numbers and starts with a letter. T alone is taken.";

const fail = (error: string) => ({ ok: false as const, error });

function cleanText(value: unknown, max: number) {
  return String(value ?? "")
    .trim()
    .slice(0, max);
}

function cleanDay(value: unknown) {
  const day = String(value ?? "");
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

function optionalId(value: unknown) {
  const id = String(value ?? "");
  return isUuid(id) ? id : null;
}

function refresh(paths: string[] = []) {
  revalidatePath("/tasks");
  revalidatePath("/tasks/projects");
  for (const path of paths) revalidatePath(path);
}

export type TaskInput = {
  title: string;
  projectId: string | null;
  personId: string | null;
  managerId?: string | null;
  extraIds?: string[];
  date: string;
  status: TaskStatus;
  priority: TaskPriority;
  expectedHours: number | null;
  description?: string;
  videoUrl?: string | null;
  links?: string;
  linkTitles?: Record<string, string>;
};

function parseTask(input: TaskInput) {
  const title = cleanText(input.title, 200);
  if (!title) return { error: "Give the task a title." } as const;
  const date = cleanDay(input.date);
  if (!date) return { error: "Pick a date." } as const;
  if (!isTaskStatus(input.status)) return { error: "Pick a status." } as const;
  if (!isTaskPriority(input.priority))
    return { error: "Pick a priority." } as const;
  const hours = readHours(input.expectedHours);
  if (hours === undefined)
    return { error: "Expected hours can be up to 1000." } as const;
  // The dialog leaves out links and video, so they stay as they are.
  const resources = input.links !== undefined;
  const videoUrl = cleanText(input.videoUrl, 2000) || null;
  const links = String(input.links ?? "").slice(0, 5000);
  return {
    row: {
      title,
      project_id: optionalId(input.projectId),
      person_id: optionalId(input.personId),
      ...(input.managerId !== undefined
        ? { manager_id: optionalId(input.managerId) }
        : null),
      task_date: date,
      status: input.status,
      priority: input.priority,
      expected_hours: hours,
      ...(input.description !== undefined
        ? { description: String(input.description).slice(0, 20000) }
        : null),
      ...(resources ? { video_url: videoUrl, links } : null),
      ...(resources && input.linkTitles !== undefined
        ? { link_titles: cleanTitles(input.linkTitles, videoUrl, links) }
        : null),
    },
  } as const;
}

export async function createTask(
  input: TaskInput,
): Promise<ActionResult<{ number: number; code: string }>> {
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  const parsed = parseTask(input);
  if ("error" in parsed) return fail(parsed.error ?? "Check the task.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_work_tasks")
    .insert(parsed.row)
    .select("number, project_number, project:app_work_projects(code)")
    .single();

  if (error || !data) return fail("The task could not be saved.");
  after(pushNews);
  refresh();
  return {
    ok: true,
    data: { number: Number(data.number), code: codeOf(data) },
  };
}

export async function updateTask(
  id: string,
  input: TaskInput,
): Promise<ActionResult<{ left: boolean }>> {
  const viewer = await requireViewer();
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That task was not found.");
  const parsed = parseTask(input);
  if ("error" in parsed) return fail(parsed.error ?? "Check the task.");

  const supabase = await createClient();
  let extraIds = input.extraIds;
  let left = false;
  if (viewer.role !== "owner") {
    extraIds ??= await getTaskExtraPeople(id);
    const place = await placeOnTask(id, viewer.id, parsed.row, extraIds);
    extraIds = place.extraIds;
    left = place.left;
  }
  if (extraIds && !(await addExtraPeople(id, extraIds)))
    return fail("The people in the chat could not be saved.");

  const { data, error } = await supabase
    .from("app_work_tasks")
    .update(parsed.row)
    .eq("id", id)
    .select("number")
    .maybeSingle();

  if (error || !data) return fail("The task could not be saved.");
  if (extraIds && !(await removeExtraPeople(id, extraIds)))
    return fail("The people in the chat could not be saved.");
  after(pushNews);
  // Someone who left can not open this page again, so it is not reloaded.
  if (!left) refresh([`/tasks/${data.number}`]);
  return { ok: true, data: { left } };
}

// Only people on a task see it. Whoever hands their task to someone else stays
// in its chat; whoever takes themselves out of the chat leaves the task.
async function placeOnTask(
  taskId: string,
  profileId: string,
  next: { person_id: string | null; manager_id?: string | null },
  extraIds: string[],
) {
  const supabase = await createClient();
  const [{ data: mine }, { data: task }] = await Promise.all([
    supabase
      .from("app_work_people")
      .select("id")
      .eq("profile_id", profileId)
      .maybeSingle(),
    supabase
      .from("app_work_tasks")
      .select("person_id, manager_id, created_by")
      .eq("id", taskId)
      .maybeSingle(),
  ]);
  if (!mine || !task) return { extraIds, left: false };
  const managerId =
    next.manager_id === undefined ? task.manager_id : next.manager_id;
  if ([next.person_id, managerId, ...extraIds].includes(mine.id))
    return { extraIds, left: false };
  if ([task.person_id, task.manager_id].includes(mine.id))
    return { extraIds: [...extraIds, String(mine.id)], left: false };
  return { extraIds, left: task.created_by !== profileId };
}

const cleanPeople = (ids: string[]) =>
  [...new Set(ids.filter(isUuid))].slice(0, 30);

async function removeExtraPeople(taskId: string, ids: string[]) {
  const wanted = cleanPeople(ids);
  const supabase = await createClient();
  let remove = supabase
    .from("app_work_task_people")
    .delete()
    .eq("task_id", taskId);
  if (wanted.length)
    remove = remove.not("person_id", "in", `(${wanted.join(",")})`);
  const { error } = await remove;
  return !error;
}

async function addExtraPeople(taskId: string, ids: string[]) {
  const wanted = cleanPeople(ids);
  if (!wanted.length) return true;
  const supabase = await createClient();
  const { error } = await supabase.from("app_work_task_people").upsert(
    wanted.map((personId) => ({ task_id: taskId, person_id: personId })),
    { onConflict: "task_id,person_id", ignoreDuplicates: true },
  );
  return !error;
}

export async function sendTaskMessage(
  taskId: string,
  draft: ChatDraft,
): Promise<ActionResult<{ message: TaskMessage }>> {
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(taskId)) return fail("That task was not found.");
  const clean = cleanDraft(draft);
  if (!clean.ok) return clean;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_work_task_messages")
    .insert({ task_id: taskId, ...clean.row })
    .select(TASK_MESSAGE_COLUMNS)
    .single();

  if (error || !data)
    return fail(
      error?.code === "P0001"
        ? error.message
        : "The message was not sent. Try again.",
    );
  after(pushNews);
  return { ok: true, data: { message: toMessage(data) } };
}

export async function loadTaskMessages(
  taskId: string,
  since: string | null,
): Promise<TaskMessage[]> {
  if (!(await getViewer())) return [];
  if (!isUuid(taskId)) return [];
  const supabase = await createClient();
  let query = supabase
    .from("app_work_task_messages")
    .select(TASK_MESSAGE_COLUMNS)
    .eq("task_id", taskId)
    .order("changed_at", { ascending: true })
    .limit(200);
  const from = pollFrom(since);
  if (from) query = query.gt("changed_at", from);
  const { data } = await query;
  return (data ?? []).map((row) => toMessage(row));
}

export async function loadEarlierTaskMessages(taskId: string, before: string) {
  if (!(await getViewer())) return { messages: [], hasEarlier: true };
  if (!isUuid(taskId) || Number.isNaN(Date.parse(before)))
    return { messages: [], hasEarlier: false };
  const messages = await getTaskMessages(taskId, before);
  return { messages, hasEarlier: messages.length === TASK_MESSAGES_PAGE };
}

export async function linkPerson(
  personId: string,
  profileId: string | null,
): Promise<ActionResult> {
  await requireRole(["owner"]);
  if (!isUuid(personId)) return fail("That name was not found.");
  if (profileId !== null && !isUuid(profileId))
    return fail("That account was not found.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("app_work_person_link", {
    person: personId,
    profile: profileId,
  });
  if (error)
    return fail(
      error.code === "P0001" ? error.message : "That could not be saved.",
    );
  refresh();
  return { ok: true };
}

export async function setTaskStatus(
  id: string,
  status: TaskStatus,
): Promise<ActionResult> {
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(id) || !isTaskStatus(status)) return fail("That did not work.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_work_tasks")
    .update({ status })
    .eq("id", id)
    .select("number")
    .maybeSingle();

  if (error || !data) return fail("The status could not be changed.");
  after(pushNews);
  refresh([`/tasks/${data.number}`]);
  return { ok: true };
}

export async function deleteTask(id: string): Promise<ActionResult> {
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That task was not found.");

  const supabase = await createClient();
  const { data: withFiles } = await supabase
    .from("app_work_task_messages")
    .select("files")
    .eq("task_id", id)
    .neq("files", "[]");
  const { data: resources } = await supabase
    .from("app_work_task_files")
    .select("path")
    .eq("task_id", id);
  const { data, error } = await supabase
    .from("app_work_tasks")
    .delete()
    .eq("id", id)
    .select("id");

  if (error) return fail("The task could not be deleted.");
  if (!data?.length)
    return fail(
      "Only the Super Admin or the person who made it can delete this task.",
    );
  const paths = (withFiles ?? []).flatMap((row) =>
    (row.files as ChatFile[]).map((file) => file.path),
  );
  after(() => removeStoragePaths(CHAT_BUCKET, paths));
  const resourcePaths = (resources ?? []).map((row) => String(row.path));
  after(() => removeStoragePaths(WORK_FILES_BUCKET, resourcePaths));
  after(pushNews);
  refresh();
  return { ok: true };
}

export async function createProject(
  name: string,
): Promise<ActionResult<{ id: string; name: string }>> {
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  const clean = cleanText(name, 120);
  if (!clean) return fail("Give the project a name.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_work_projects")
    .insert({ name: clean })
    .select("id, name")
    .single();

  if (error?.code === "23505") return fail(NAME_TAKEN);
  if (error || !data) return fail("The project could not be added.");
  refresh();
  return { ok: true, data: { id: String(data.id), name: String(data.name) } };
}

export async function saveProject(
  id: string,
  input: { name: string; code: string },
): Promise<ActionResult> {
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That project was not found.");
  const clean = cleanText(input.name, 120);
  if (!clean) return fail("Give the project a name.");
  const code = cleanProjectCode(String(input.code ?? ""));
  if (!isProjectCode(code)) return fail(CODE_RULE);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_work_projects")
    .update({ name: clean, code })
    .eq("id", id)
    .select("id");

  if (error?.code === "23505")
    return fail(
      error.message.includes("app_work_projects_code_key")
        ? `Another project already uses ${code}. Pick a different ID.`
        : NAME_TAKEN,
    );
  if (error || !data?.length) return fail("The project could not be saved.");
  refresh([`/tasks/projects/${id}`]);
  return { ok: true };
}

export async function pinProject(
  id: string,
  pinned: boolean,
): Promise<ActionResult> {
  await requireViewer();
  if (!isUuid(id)) return { ok: false, error: "Project not found." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_work_project_pin", {
    project: id,
    pinned,
  });
  if (error) return { ok: false, error: "Could not save the pin. Try again." };
  return { ok: true };
}

export async function deleteProject(id: string): Promise<ActionResult> {
  await requireRole(["owner"]);
  if (!isUuid(id)) return fail("That project was not found.");

  const supabase = await createClient();
  const [files, onboarding, chatFiles, shared] = await Promise.all([
    getFiles({ kind: "project", id }),
    getFiles({ kind: "onboarding", id }),
    projectChatFiles(id),
    getSharedFiles(id),
  ]);
  const { data, error } = await supabase
    .from("app_work_projects")
    .delete()
    .eq("id", id)
    .select("id, logo_path, logo_dark_path");

  if (error?.code === "P0001") return fail(error.message);
  if (error || !data?.length) return fail("The project could not be deleted.");
  const logos = [data[0].logo_path, data[0].logo_dark_path]
    .filter(Boolean)
    .map(String);
  if (logos.length) after(() => removeStoragePaths(WORK_LOGOS_BUCKET, logos));
  const paths = [...files, ...onboarding].map((file) => file.path);
  after(() => removeStoragePaths(WORK_FILES_BUCKET, paths));
  after(() => removeStoragePaths(CHAT_BUCKET, chatFiles));
  after(() =>
    removeStoragePaths(
      CLIENT_FILES_BUCKET,
      shared.map((file) => file.path),
    ),
  );
  refresh();
  return { ok: true };
}

export async function saveProjectLinks(
  id: string,
  links: string,
  linkTitles: Record<string, string>,
): Promise<ActionResult> {
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That project was not found.");
  const text = String(links ?? "");
  if (text.length > 20000) return fail("That is too many links.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_work_projects")
    .update({ links: text, link_titles: cleanTitles(linkTitles, null, text) })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) return fail("The links could not be saved.");
  revalidatePath(`/tasks/projects/${id}`);
  return { ok: true };
}

const LOGO_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

export async function startProjectLogoUpload(
  projectId: string,
  file: { type: string; size: number },
): Promise<ActionResult<{ path: string; url: string }>> {
  await requireViewer();
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(projectId)) return fail("That project was not found.");
  const ext = LOGO_TYPES[String(file.type)];
  if (!ext) return fail("Use a PNG, JPG or WebP picture.");
  if (!file.size || file.size > WORK_LOGO_MAX)
    return fail("The logo can be up to 2 MB.");
  const path = `project/${projectId}/${randomUUID()}.${ext}`;
  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from(WORK_LOGOS_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) return fail("The upload could not start. Try again.");
  return { ok: true, data: { path, url: data.signedUrl } };
}

// Puts up a new logo (or takes it off with null) and removes the old file.
// which: the logo for light mode (also used in dark mode when there is no
// dark one), the dark mode one, or both (only to take them off).
export async function setProjectLogo(
  projectId: string,
  path: string | null,
  which: "light" | "dark" | "both" = "light",
): Promise<ActionResult<{ logo: string | null; logoDark: string | null }>> {
  await requireViewer();
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(projectId)) return fail("That project was not found.");
  if (!["light", "dark", "both"].includes(which)) return fail("Pick a logo.");
  if (which === "both" && path !== null) return fail("Pick a logo.");
  if (path !== null && !isProjectLogoPath(String(path), projectId))
    return fail("The logo did not upload. Try again.");

  const supabase = await createClient();
  const { data: before } = await supabase
    .from("app_work_projects")
    .select("logo_path, logo_dark_path")
    .eq("id", projectId)
    .maybeSingle();
  const change =
    which === "both"
      ? { logo_path: null, logo_dark_path: null }
      : which === "dark"
        ? { logo_dark_path: path }
        : { logo_path: path };
  const { data, error } = await supabase
    .from("app_work_projects")
    .update(change)
    .eq("id", projectId)
    .select("logo_path, logo_dark_path");
  if (error || !data?.length) return fail("The logo could not be saved.");

  const kept = new Set(
    [data[0].logo_path, data[0].logo_dark_path].filter(Boolean),
  );
  const gone = [before?.logo_path, before?.logo_dark_path].filter(
    (old): old is string => typeof old === "string" && !kept.has(old),
  );
  if (gone.length) after(() => removeStoragePaths(WORK_LOGOS_BUCKET, gone));
  refresh([`/tasks/projects/${projectId}`]);
  return {
    ok: true,
    data: {
      logo: projectLogoUrl(data[0].logo_path),
      logoDark: projectLogoUrl(data[0].logo_dark_path),
    },
  };
}

export async function saveSecret(
  projectId: string,
  secretId: string | null,
  key: string,
  value: string | null,
): Promise<ActionResult> {
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(projectId)) return fail("That project was not found.");
  if (secretId !== null && !isUuid(secretId))
    return fail("That key was not found.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("app_work_secret_save", {
    project: projectId,
    target: secretId,
    new_key: key,
    new_value: value,
  });

  if (error)
    return fail(
      error.code === "P0001" ? error.message : "That could not be saved.",
    );
  revalidatePath(`/tasks/projects/${projectId}`);
  return { ok: true };
}

export async function revealSecret(
  secretId: string,
): Promise<ActionResult<{ value: string }>> {
  await requireViewer();
  if (!isUuid(secretId)) return fail("That key was not found.");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_work_secret_value", {
    target: secretId,
  });

  if (error || typeof data !== "string")
    return fail("The value could not be read.");
  return { ok: true, data: { value: data } };
}

export async function deleteSecret(
  projectId: string,
  secretId: string,
): Promise<ActionResult> {
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(secretId)) return fail("That key was not found.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("app_work_secret_delete", {
    target: secretId,
  });

  if (error) return fail("That could not be deleted.");
  revalidatePath(`/tasks/projects/${projectId}`);
  return { ok: true };
}

// Resources: files and photos ------------------------------------------------------

const homeOf = (home: ResourceHome): ResourceHome | null =>
  ["task", "project", "onboarding"].includes(home?.kind) && isUuid(home.id)
    ? { kind: home.kind, id: home.id }
    : null;

export async function startWorkFileUpload(
  place: ResourceHome,
  file: { name: string; size: number },
): Promise<ActionResult<{ path: string; url: string }>> {
  const viewer = await getViewer();
  if (!viewer) return fail("That did not work. Try again, or sign in again.");
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  const home = homeOf(place);
  if (!home) return fail("That page was not found.");
  if (!file.size) return fail(`${file.name} is empty.`);
  if (file.size > UPLOAD_MAX) return fail(TOO_BIG);
  const safe =
    String(file.name)
      .replace(/[^\w.-]+/g, "_")
      .slice(-80) || "file";
  const folder = home.kind === "task" ? "task" : "project";
  const path = `${folder}/${home.id}/${viewer.id}/${randomUUID()}-${safe}`;
  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from(WORK_FILES_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) return fail("The upload could not start. Try again.");
  return { ok: true, data: { path, url: data.signedUrl } };
}

export async function addWorkFiles(
  place: ResourceHome,
  files: ChatFile[],
): Promise<ActionResult<{ files: TaskFile[] }>> {
  await requireViewer();
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  const home = homeOf(place);
  if (!home) return fail("That page was not found.");
  const list = Array.isArray(files) ? files.slice(0, WORK_FILES_AT_ONCE) : [];
  if (!list.length) return fail("Pick a file first.");

  const supabase = await createClient();
  const rows = list.map((file) => ({
    path: String(file.path),
    name: String(file.name ?? "").slice(0, 200),
    type: String(file.type ?? "").slice(0, 120),
    size: Number(file.size) || 0,
    width: Number.isFinite(file.width) ? file.width : null,
    height: Number.isFinite(file.height) ? file.height : null,
  }));
  const { error } =
    home.kind === "task"
      ? await supabase.rpc("app_work_task_files_add", {
          task: home.id,
          files: rows,
        })
      : await supabase.rpc("app_work_project_files_add", {
          project: home.id,
          files: rows,
          for_onboarding: home.kind === "onboarding",
        });
  if (error)
    return fail(
      error.code === "P0001" ? error.message : "The files were not added.",
    );
  after(pushNews);
  return { ok: true, data: { files: await getFiles(home) } };
}

export async function removeWorkFile(
  place: ResourceHome,
  fileId: string,
): Promise<ActionResult<{ files: TaskFile[] }>> {
  await requireViewer();
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  const home = homeOf(place);
  if (!home || !isUuid(fileId)) return fail("That file was not found.");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    home.kind === "task"
      ? "app_work_task_file_delete"
      : "app_work_project_file_delete",
    { target: fileId },
  );
  if (error)
    return fail(
      error.code === "P0001" || error.code === "42501"
        ? error.message
        : "The file was not removed.",
    );
  if (typeof data === "string" && isWorkFilePath(data))
    after(() => removeStoragePaths(WORK_FILES_BUCKET, [data]));
  after(pushNews);
  return { ok: true, data: { files: await getFiles(home) } };
}

// Resources: keys (people on the task only) ----------------------------------------

export async function saveTaskKey(
  taskId: string,
  keyId: string | null,
  key: string,
  value: string | null,
): Promise<ActionResult> {
  await requireViewer();
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(taskId)) return fail("That task was not found.");
  if (keyId !== null && !isUuid(keyId)) return fail("That key was not found.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("app_work_task_secret_save", {
    task: taskId,
    target: keyId,
    new_key: key,
    new_value: value,
  });
  if (error)
    return fail(
      error.code === "P0001" || error.code === "42501"
        ? error.message
        : "That could not be saved.",
    );
  after(pushNews);
  return { ok: true };
}

export async function deleteTaskKey(
  taskId: string,
  keyId: string,
): Promise<ActionResult> {
  await requireViewer();
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(taskId) || !isUuid(keyId)) return fail("That key was not found.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("app_work_secret_delete", {
    target: keyId,
  });
  if (error)
    return fail(
      error.code === "42501" ? error.message : "That could not be deleted.",
    );
  after(pushNews);
  return { ok: true };
}
