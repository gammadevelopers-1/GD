import "server-only";

import { withFaces } from "@/data/faces";
import { chatFilesOf } from "@/data/work";
import type { ClientFile } from "@/lib/clients/files";
import { createClient } from "@/lib/supabase/server";

// Only the files that were shared, without the ones from the chat.
export async function getSharedFiles(projectId: string): Promise<ClientFile[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_client_files")
    .select(
      "id, title, path, name, type, size, tags, added_by, added_by_name, created_at",
    )
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });
  if (error) throw new Error("The files could not be loaded.");
  return data.map((row) => ({
    id: String(row.id),
    title: String(row.title),
    path: String(row.path),
    name: String(row.name),
    type: String(row.type),
    size: Number(row.size),
    width: null,
    height: null,
    tags: ((row.tags ?? []) as string[]).map(String),
    addedBy: row.added_by ? String(row.added_by) : null,
    addedByName: String(row.added_by_name),
    createdAt: String(row.created_at),
  }));
}

// From the project's chats this person is in.
async function getChatFiles(projectId: string): Promise<ClientFile[]> {
  const supabase = await createClient();
  const { data: rooms } = await supabase
    .from("app_channels")
    .select("id")
    .eq("project_id", projectId);
  if (!rooms?.length) return [];
  const { data } = await supabase
    .from("app_channel_messages")
    .select("id, author_id, author_name, files, created_at")
    .in(
      "channel_id",
      rooms.map((room) => room.id),
    )
    .is("deleted_at", null)
    .neq("files", "[]")
    .order("created_at", { ascending: false })
    .limit(500);
  return chatFilesOf(data ?? []).map((file) => ({
    ...file,
    title: file.name,
    tags: [],
  }));
}

export async function getClientFiles(projectId: string): Promise<ClientFile[]> {
  const [shared, sent] = await Promise.all([
    getSharedFiles(projectId),
    getChatFiles(projectId),
  ]);
  return withFaces(
    [...shared, ...sent].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  );
}
