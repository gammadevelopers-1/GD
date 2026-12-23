"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import {
  getViewer,
  mayChange,
  requireRole,
  requireViewer,
  VIEW_ONLY,
} from "@/data/auth";
import { MESSAGE_COLUMNS, toMessage } from "@/data/work";
import {
  CHAT_BUCKET,
  cleanDraft,
  pollFrom,
  type ChatDraft,
  type ChatFile,
} from "@/lib/chat/messages";
import { pushNews } from "@/lib/notifications/push";
import { removeStoragePaths } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/projects/validation";
import {
  isTaskStatus,
  type TaskMessage,
  type TaskStatus,
} from "@/lib/work/tasks";

export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : { data: T }))
  | { ok: false; error: string };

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
  description?: string;
  videoUrl?: string | null;
  links?: string;
};

function parseTask(input: TaskInput) {
  const title = cleanText(input.title, 200);
  if (!title) return { error: "Give the task a title." } as const;
  const date = cleanDay(input.date);
  if (!date) return { error: "Pick a date." } as const;
  if (!isTaskStatus(input.status)) return { error: "Pick a status." } as const;
  const videoUrl = cleanText(input.videoUrl, 2000) || null;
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
      description: String(input.description ?? "").slice(0, 20000),
      video_url: videoUrl,
      links: String(input.links ?? "").slice(0, 5000),
    },
  } as const;
}

export async function createTask(
  input: TaskInput,
): Promise<ActionResult<{ number: number }>> {
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  const parsed = parseTask(input);
  if ("error" in parsed) return fail(parsed.error ?? "Check the task.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_work_tasks")
    .insert(parsed.row)
    .select("number")
    .single();

  if (error || !data) return fail("The task could not be saved.");
  after(pushNews);
  refresh();
  return { ok: true, data: { number: Number(data.number) } };
}

export async function updateTask(
  id: string,
  input: TaskInput,
): Promise<ActionResult> {
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That task was not found.");
  const parsed = parseTask(input);
  if ("error" in parsed) return fail(parsed.error ?? "Check the task.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_work_tasks")
    .update(parsed.row)
    .eq("id", id)
    .select("number")
    .maybeSingle();

  if (error || !data) return fail("The task could not be saved.");
  if (input.extraIds) {
    const saved = await saveExtraPeople(id, input.extraIds);
    if (!saved) return fail("The people in the chat could not be saved.");
  }
  after(pushNews);
  refresh([`/tasks/${data.number}`]);
  return { ok: true };
}

async function saveExtraPeople(taskId: string, ids: string[]) {
  const wanted = [...new Set(ids.filter(isUuid))].slice(0, 30);
  const supabase = await createClient();
  let remove = supabase
    .from("app_work_task_people")
    .delete()
    .eq("task_id", taskId);
  if (wanted.length)
    remove = remove.not("person_id", "in", `(${wanted.join(",")})`);
  const { error: removeError } = await remove;
  if (removeError) return false;
  if (!wanted.length) return true;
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
    .select(MESSAGE_COLUMNS)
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
    .select(MESSAGE_COLUMNS)
    .eq("task_id", taskId)
    .order("changed_at", { ascending: true })
    .limit(200);
  const from = pollFrom(since);
  if (from) query = query.gt("changed_at", from);
  const { data } = await query;
  return (data ?? []).map((row) => toMessage(row));
}

export async function markTaskChatRead(number: number): Promise<number> {
  const viewer = await getViewer();
  if (!viewer) return 0;
  if (!Number.isInteger(number) || number < 1) return 0;
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_notifications")
    .select("id")
    .eq("profile_id", viewer.id)
    .eq("kind", "task_chat")
    .eq("href", `/tasks/${number}`)
    .is("read_at", null)
    .limit(200);
  const ids = (data ?? []).map((row) => String(row.id));
  if (!ids.length) return 0;
  const { error } = await supabase.rpc("app_mark_notifications_read", {
    target_ids: ids,
  });
  return error ? 0 : ids.length;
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

  if (error?.code === "23505")
    return fail("There is already a project with that name.");
  if (error || !data) return fail("The project could not be added.");
  refresh();
  return { ok: true, data: { id: String(data.id), name: String(data.name) } };
}

export async function renameProject(
  id: string,
  name: string,
): Promise<ActionResult> {
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That project was not found.");
  const clean = cleanText(name, 120);
  if (!clean) return fail("Give the project a name.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_work_projects")
    .update({ name: clean })
    .eq("id", id)
    .select("id");

  if (error?.code === "23505")
    return fail("There is already a project with that name.");
  if (error || !data?.length) return fail("The name could not be saved.");
  refresh([`/tasks/projects/${id}`]);
  return { ok: true };
}

export async function deleteProject(id: string): Promise<ActionResult> {
  await requireRole(["owner"]);
  if (!isUuid(id)) return fail("That project was not found.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_work_projects")
    .delete()
    .eq("id", id)
    .select("id");

  if (error || !data?.length) return fail("The project could not be deleted.");
  refresh();
  return { ok: true };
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
