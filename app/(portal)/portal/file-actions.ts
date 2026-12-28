"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { getViewer, mayChange, VIEW_ONLY } from "@/data/auth";
import { getChatter } from "@/data/team-chat";
import type { ChatFile } from "@/lib/chat/messages";
import { CLIENT_FILES_BUCKET } from "@/lib/clients/files";
import { TOO_BIG, UPLOAD_MAX } from "@/lib/files/limit";
import { pushNews } from "@/lib/notifications/push";
import { isUuid } from "@/lib/projects/validation";
import { removeStoragePaths } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Result<T = null> = { ok: true; data: T } | { ok: false; error: string };

const fail = (error: string) => ({ ok: false as const, error });

// The team or the client of the project. The database checks which project.
async function sharer() {
  const chatter = await getChatter();
  if (!chatter) return fail("Sign in again, then try once more.");
  if ((await getViewer()) && !(await mayChange("projects")))
    return fail(VIEW_ONLY);
  return { ok: true as const, id: chatter.id };
}

const keepTags = (tags: unknown) =>
  Array.isArray(tags) ? tags.slice(0, 20).map(String) : [];

const refresh = () => {
  revalidatePath("/portal/project/[projectId]/resources", "page");
  revalidatePath("/tasks/projects/[id]", "page");
};

export async function startClientUpload(
  projectId: string,
  file: { name: string; size: number },
): Promise<Result<{ path: string; url: string }>> {
  const who = await sharer();
  if (!who.ok) return who;
  if (!isUuid(projectId)) return fail("That project was not found.");
  if (!file.size) return fail(`${file.name} is empty.`);
  if (file.size > UPLOAD_MAX) return fail(TOO_BIG);
  const safe =
    String(file.name)
      .replace(/[^\w.-]+/g, "_")
      .slice(-80) || "file";
  const path = `${projectId}/${who.id}/${randomUUID()}-${safe}`;
  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from(CLIENT_FILES_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) return fail("The upload could not start. Try again.");
  return { ok: true, data: { path, url: data.signedUrl } };
}

export async function addClientFiles(
  projectId: string,
  files: (ChatFile & { title: string })[],
  tags: string[] = [],
): Promise<Result<string[]>> {
  const who = await sharer();
  if (!who.ok) return who;
  if (!isUuid(projectId) || !Array.isArray(files) || !files.length)
    return fail("Pick a file first.");
  if (files.length > 20) return fail("Add up to 20 files at a time.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_client_files")
    .insert(
      files.map((file) => ({
        project_id: projectId,
        title:
          String(file.title ?? "")
            .trim()
            .slice(0, 200) || String(file.name).slice(0, 200),
        path: String(file.path),
        name: String(file.name).slice(0, 200),
        type: String(file.type ?? "").slice(0, 200),
        size: Number(file.size) || 0,
        tags: keepTags(tags),
      })),
    )
    .select("id");
  if (error)
    return fail(
      error.code === "P0001"
        ? error.message
        : "The files were not saved. Try again.",
    );
  after(pushNews);
  refresh();
  return { ok: true, data: data.map((row) => String(row.id)) };
}

export async function saveClientFile(
  id: string,
  title: string,
  tags: string[],
): Promise<Result> {
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  const clean = String(title ?? "")
    .trim()
    .slice(0, 200);
  if (!isUuid(id) || !clean) return fail("Give the file a name.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_client_files")
    .update({ title: clean, tags: keepTags(tags) })
    .eq("id", id)
    .select("id");
  if (error?.code === "P0001") return fail(error.message);
  if (error || !data.length) return fail("The file was not saved. Try again.");
  refresh();
  return { ok: true, data: null };
}

export async function deleteClientFile(id: string): Promise<Result> {
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That file was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_client_files")
    .delete()
    .eq("id", id)
    .select("path");
  if (error || !data.length)
    return fail("The file was not deleted. Try again.");
  after(() =>
    removeStoragePaths(
      CLIENT_FILES_BUCKET,
      data.map((row) => String(row.path)),
    ),
  );
  refresh();
  return { ok: true, data: null };
}
