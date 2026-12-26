import "server-only";

import { cache } from "react";

import { getViewer } from "@/data/auth";
import { getClientViewer } from "@/data/portal";
import { MESSAGE_COLUMNS, toMessage } from "@/data/work";
import type { ChatChannel, RemovedPerson } from "@/lib/chat/channels";
import {
  pollFrom,
  type ChatFile,
  type ChatMessage,
  type ChatRoomId,
} from "@/lib/chat/messages";
import { chatPhotoUrl, type ChatPerson } from "@/lib/chat/people";
import { createClient } from "@/lib/supabase/server";
import { projectLogoUrl } from "@/lib/work/resources";

const PAGE = 100;

// Whoever is using the chat: someone on the team, or a client in their own chat.
export async function getChatter() {
  return (await getViewer()) ?? (await getClientViewer());
}

// null is Team chat.
function messagesOf(
  supabase: Awaited<ReturnType<typeof createClient>>,
  channelId: string | null,
) {
  return channelId
    ? supabase
        .from("app_channel_messages")
        .select(MESSAGE_COLUMNS)
        .eq("channel_id", channelId)
    : supabase.from("app_team_messages").select(MESSAGE_COLUMNS);
}

export async function getMessages(
  channelId: string | null,
  before?: string,
): Promise<{ messages: ChatMessage[]; hasEarlier: boolean }> {
  let query = messagesOf(await createClient(), channelId)
    .order("created_at", { ascending: false })
    .limit(PAGE + 1);
  if (before) query = query.lt("created_at", before);
  const { data, error } = await query;
  if (error) throw new Error("The chat could not be loaded.");
  return {
    messages: data.slice(0, PAGE).reverse().map(toMessage),
    hasEarlier: data.length > PAGE,
  };
}

export async function getNewMessages(
  channelId: string | null,
  since: string | null,
): Promise<ChatMessage[]> {
  let query = messagesOf(await createClient(), channelId)
    .order("changed_at", { ascending: true })
    .limit(200);
  const from = pollFrom(since);
  if (from) query = query.gt("changed_at", from);
  const { data } = await query;
  return (data ?? []).map((row) => toMessage(row));
}

// Every file sent in a channel, for when it is deleted.
export async function channelFiles(channelId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_channel_messages")
    .select("files")
    .eq("channel_id", channelId)
    .neq("files", "[]");
  return (data ?? []).flatMap((row) =>
    ((row.files ?? []) as ChatFile[]).map((file) => file.path),
  );
}

const CHANNEL_COLUMNS =
  "id, name, project:project_id(id, name, logo_path, logo_dark_path), people:app_channel_people(profile_id)";

function toChannel(row: Record<string, unknown>): ChatChannel {
  const project = row.project as Record<string, unknown> | null;
  return {
    id: String(row.id),
    name: String(project?.name ?? row.name),
    project: project
      ? {
          id: String(project.id),
          logo: projectLogoUrl(project.logo_path),
          logoDark: projectLogoUrl(project.logo_dark_path),
        }
      : null,
    people: ((row.people ?? []) as { profile_id: string }[]).map((item) =>
      String(item.profile_id),
    ),
  };
}

// Every channel this person can open, client chats included.
export const getChannels = cache(async (): Promise<ChatChannel[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_channels")
    .select(CHANNEL_COLUMNS);
  if (error) throw new Error("The channels could not be loaded.");
  return data
    .map((row) => toChannel(row))
    .sort((a, b) => a.name.localeCompare(b.name));
});

export async function getProjectChannel(projectId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_channels")
    .select("id")
    .eq("project_id", projectId)
    .maybeSingle();
  return data ? String(data.id) : null;
}

export async function getChatPeople(
  room: ChatRoomId | null,
  typing = false,
): Promise<ChatPerson[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_chat_here", {
    room,
    typing,
  });
  if (error) throw new Error("The people could not be loaded.");
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    photo: chatPhotoUrl(row.avatar_path),
    seenAt: row.seen_at ? String(row.seen_at) : null,
    online: Boolean(row.online),
    typing: Boolean(row.is_typing),
    readAt: row.read_at ? String(row.read_at) : null,
  }));
}

export async function isInTeamChat() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_in_team_chat");
  if (error) throw new Error("The chat could not be loaded.");
  return data === true;
}

// Who the Super Admin took out of Team chat or a client chat.
export async function getRemovedPeople(
  room: ChatRoomId,
): Promise<RemovedPerson[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_chat_removed_people", {
    room,
  });
  if (error) throw new Error("The people could not be loaded.");
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    photo: chatPhotoUrl(row.avatar_path),
  }));
}
