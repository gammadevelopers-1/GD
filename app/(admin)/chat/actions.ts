"use server";

import { randomUUID } from "node:crypto";
import { after } from "next/server";

import { getViewer, mayChange, VIEW_ONLY } from "@/data/auth";
import { getTeamMessages } from "@/data/team-chat";
import { MESSAGE_COLUMNS, toMessage, toReactions } from "@/data/work";
import {
  CHAT_BUCKET,
  CHAT_FILE_MAX,
  cleanDraft,
  pollFrom,
  type ChatDraft,
  type ChatFile,
  type ChatMessage,
  type ChatReaction,
  type ChatRoomId,
} from "@/lib/chat/messages";
import { pushNews } from "@/lib/notifications/push";
import { isUuid } from "@/lib/projects/validation";
import { removeStoragePaths } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const OFFLINE = "That did not work. Try again, or sign in again.";

const tabOf = (room: ChatRoomId) => (room === "team" ? "chat" : "projects");

const fail = (error: string) => ({ ok: false as const, error });

export async function startChatUpload(
  room: ChatRoomId,
  file: { name: string; size: number },
): Promise<Result<{ path: string; url: string }>> {
  const viewer = await getViewer();
  if (!viewer) return fail(OFFLINE);
  if (!(await mayChange(tabOf(room)))) return fail(VIEW_ONLY);
  if (room !== "team" && !isUuid(room)) return fail("That chat was not found.");
  if (!file.size) return fail(`${file.name} is empty.`);
  if (file.size > CHAT_FILE_MAX) return fail("Files can be up to 50 MB.");
  const safe =
    String(file.name)
      .replace(/[^\w.-]+/g, "_")
      .slice(-80) || "file";
  const folder = room === "team" ? "team" : `task/${room}`;
  const path = `${folder}/${viewer.id}/${randomUUID()}-${safe}`;
  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from(CHAT_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) return fail("The upload could not start. Try again.");
  return { ok: true, data: { path, url: data.signedUrl } };
}

export async function reactToMessage(
  room: ChatRoomId,
  id: string,
  emoji: string,
): Promise<Result<ChatReaction[]>> {
  if (!(await mayChange(tabOf(room)))) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That message was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_chat_react", {
    room: room === "team" ? "team" : "task",
    message: id,
    emoji: String(emoji),
  });
  if (error) return fail("The reaction was not saved. Try again.");
  return { ok: true, data: toReactions(data) };
}

export async function editChatMessage(
  room: ChatRoomId,
  id: string,
  body: string,
): Promise<Result<null>> {
  if (!(await mayChange(tabOf(room)))) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That message was not found.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_chat_edit", {
    room: room === "team" ? "team" : "task",
    message: id,
    new_body: String(body ?? ""),
  });
  if (error)
    return fail(
      error.code === "P0001"
        ? error.message
        : "The change was not saved. Try again.",
    );
  return { ok: true, data: null };
}

export async function deleteChatMessage(
  room: ChatRoomId,
  id: string,
): Promise<Result<null>> {
  if (!(await mayChange(tabOf(room)))) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That message was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_chat_delete", {
    room: room === "team" ? "team" : "task",
    message: id,
  });
  if (error) return fail("The message was not deleted. Try again.");
  const paths = ((data ?? []) as ChatFile[]).map((file) => file.path);
  after(() => removeStoragePaths(CHAT_BUCKET, paths));
  return { ok: true, data: null };
}

export async function sendTeamMessage(
  draft: ChatDraft,
): Promise<Result<{ message: ChatMessage }>> {
  if (!(await mayChange("chat"))) return fail(VIEW_ONLY);
  const clean = cleanDraft(draft);
  if (!clean.ok) return clean;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_team_messages")
    .insert(clean.row)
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

export async function loadTeamMessages(
  since: string | null,
): Promise<ChatMessage[]> {
  if (!(await getViewer())) return [];
  const supabase = await createClient();
  let query = supabase
    .from("app_team_messages")
    .select(MESSAGE_COLUMNS)
    .order("changed_at", { ascending: true })
    .limit(200);
  const from = pollFrom(since);
  if (from) query = query.gt("changed_at", from);
  const { data } = await query;
  return (data ?? []).map((row) => toMessage(row));
}

export async function loadEarlierTeamMessages(before: string) {
  if (!(await getViewer())) return { messages: [], hasEarlier: true };
  if (Number.isNaN(Date.parse(before)))
    return { messages: [], hasEarlier: false };
  return getTeamMessages(before);
}

export async function markTeamChatRead(): Promise<number> {
  const viewer = await getViewer();
  if (!viewer) return 0;
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_notifications")
    .select("id")
    .eq("profile_id", viewer.id)
    .eq("kind", "team_chat")
    .is("read_at", null)
    .limit(1000);
  const ids = (data ?? []).map((row) => String(row.id));
  if (!ids.length) return 0;
  const { error } = await supabase.rpc("app_mark_notifications_read", {
    target_ids: ids,
  });
  return error ? 0 : ids.length;
}
