"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { after } from "next/server";

import {
  getLoginId,
  getViewer,
  mayChange,
  requireRole,
  VIEW_ONLY,
} from "@/data/auth";
import {
  channelFiles,
  getChatter,
  getMessages,
  getNewMessages,
} from "@/data/team-chat";
import { MESSAGE_COLUMNS, toMessage, toReactions } from "@/data/work";
import {
  CHAT_BUCKET,
  channelRoom,
  cleanDraft,
  roomKind,
  type ChatDraft,
  type ChatFile,
  type ChatMessage,
  type ChatReaction,
  type ChatRoomId,
} from "@/lib/chat/messages";
import { TOO_BIG, UPLOAD_MAX } from "@/lib/files/limit";
import { pushNews, pushRead } from "@/lib/notifications/push";
import { isUuid } from "@/lib/projects/validation";
import { removeStoragePaths } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const OFFLINE = "That did not work. Try again, or sign in again.";

const fail = (error: string) => ({ ok: false as const, error });

// Who may write in this room. In a channel, clients count too and the database decides.
async function writerIn(room: ChatRoomId) {
  const kind = roomKind(String(room));
  if (!kind) return { ok: false as const, error: "That chat was not found." };
  const chatter = await getChatter();
  if (!chatter) return fail(OFFLINE);
  if (
    kind !== "channel" &&
    !(await mayChange(kind === "team" ? "chat" : "projects"))
  )
    return fail(VIEW_ONLY);
  return { ok: true as const, kind, id: chatter.id };
}

export async function startChatUpload(
  room: ChatRoomId,
  file: { name: string; size: number },
): Promise<Result<{ path: string; url: string }>> {
  const writer = await writerIn(room);
  if (!writer.ok) return writer;
  if (!file.size) return fail(`${file.name} is empty.`);
  if (file.size > UPLOAD_MAX) return fail(TOO_BIG);
  const safe =
    String(file.name)
      .replace(/[^\w.-]+/g, "_")
      .slice(-80) || "file";
  // A channel room already reads "channel/<id>", like its folder.
  const folder = writer.kind === "task" ? `task/${room}` : room;
  const path = `${folder}/${writer.id}/${randomUUID()}-${safe}`;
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
  const writer = await writerIn(room);
  if (!writer.ok) return writer;
  if (!isUuid(id)) return fail("That message was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_chat_react", {
    room: writer.kind,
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
  const writer = await writerIn(room);
  if (!writer.ok) return writer;
  if (!isUuid(id)) return fail("That message was not found.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_chat_edit", {
    room: writer.kind,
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
  const writer = await writerIn(room);
  if (!writer.ok) return writer;
  if (!isUuid(id)) return fail("That message was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_chat_delete", {
    room: writer.kind,
    message: id,
  });
  if (error) return fail("The message was not deleted. Try again.");
  const paths = ((data ?? []) as ChatFile[]).map((file) => file.path);
  after(() => removeStoragePaths(CHAT_BUCKET, paths));
  return { ok: true, data: null };
}

// A null channel is Team chat.
async function send(
  channelId: string | null,
  draft: ChatDraft,
): Promise<Result<{ message: ChatMessage }>> {
  const writer = await writerIn(channelId ? channelRoom(channelId) : "team");
  if (!writer.ok) return writer;
  const clean = cleanDraft(draft);
  if (!clean.ok) return clean;

  const supabase = await createClient();
  const { data, error } = await (
    channelId
      ? supabase
          .from("app_channel_messages")
          .insert({ ...clean.row, channel_id: channelId })
      : supabase.from("app_team_messages").insert(clean.row)
  )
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

export async function sendTeamMessage(draft: ChatDraft) {
  return send(null, draft);
}

export async function sendChannelMessage(channelId: string, draft: ChatDraft) {
  return send(String(channelId), draft);
}

export async function loadTeamMessages(
  since: string | null,
): Promise<ChatMessage[]> {
  return (await getViewer()) ? getNewMessages(null, since) : [];
}

export async function loadChannelMessages(
  channelId: string,
  since: string | null,
): Promise<ChatMessage[]> {
  return isUuid(channelId) && (await getChatter())
    ? getNewMessages(channelId, since)
    : [];
}

export async function loadEarlierTeamMessages(before: string) {
  if (!(await getViewer())) return { messages: [], hasEarlier: true };
  if (Number.isNaN(Date.parse(before)))
    return { messages: [], hasEarlier: false };
  return getMessages(null, before);
}

export async function loadEarlierChannelMessages(
  channelId: string,
  before: string,
) {
  if (!(await getChatter())) return { messages: [], hasEarlier: true };
  if (!isUuid(channelId) || Number.isNaN(Date.parse(before)))
    return { messages: [], hasEarlier: false };
  return getMessages(channelId, before);
}

export async function markChatRead(room: ChatRoomId): Promise<number> {
  const chatter = await getChatter();
  if (!chatter || !roomKind(String(room))) return 0;
  const supabase = await createClient();
  const { data } = await supabase.rpc("app_chat_read", { room });
  const cleared = Number(data) || 0;
  if (cleared) {
    const login = await getLoginId();
    after(() => pushRead(chatter.id, login));
  }
  return cleared;
}

export async function saveChannel(
  id: string | null,
  name: string,
  people: string[],
  // The project whose client is in it. Only for a new channel.
  projectId: string | null = null,
): Promise<Result<{ id: string }>> {
  await requireRole(["owner"]);
  if (id !== null && !isUuid(id)) return fail("That channel was not found.");
  if (projectId !== null && !isUuid(projectId))
    return fail("That project was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_channel_save", {
    target: id,
    new_name: String(name ?? ""),
    people: (Array.isArray(people) ? people : []).filter((item) =>
      isUuid(String(item)),
    ),
    home: projectId,
  });
  if (error)
    return fail(
      error.code === "P0001"
        ? error.message
        : "The channel was not saved. Try again.",
    );
  after(pushNews);
  revalidatePath("/chat", "layout");
  return { ok: true, data: { id: String(data) } };
}

export async function deleteChannel(id: string): Promise<Result<null>> {
  await requireRole(["owner"]);
  if (!isUuid(id)) return fail("That channel was not found.");
  const supabase = await createClient();
  const paths = await channelFiles(id);
  const { data, error } = await supabase
    .from("app_channels")
    .delete()
    .eq("id", id)
    .select("id");
  if (error || !data.length)
    return fail("The channel was not deleted. Try again.");
  after(() => removeStoragePaths(CHAT_BUCKET, paths));
  revalidatePath("/chat", "layout");
  return { ok: true, data: null };
}

// Takes someone out of a chat, or lets them back in.
export async function setChatPerson(
  room: ChatRoomId,
  person: string,
  allowed: boolean,
): Promise<Result<null>> {
  await requireRole(["owner"]);
  if (roomKind(String(room)) === "task" || !isUuid(person))
    return fail("That person was not found.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_chat_person", {
    room: String(room),
    person,
    allowed: allowed === true,
  });
  if (error)
    return fail(
      error.code === "P0001"
        ? error.message
        : "The change was not saved. Try again.",
    );
  revalidatePath("/chat", "layout");
  return { ok: true, data: null };
}
