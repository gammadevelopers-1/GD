import "server-only";

import { MESSAGE_COLUMNS, toMessage } from "@/data/work";
import { createClient } from "@/lib/supabase/server";
import type { ChatRoomId } from "@/lib/chat/messages";
import type { ChatPerson } from "@/lib/chat/people";
import type { TaskMessage } from "@/lib/work/tasks";

const PAGE = 100;

export async function getTeamMessages(
  before?: string,
): Promise<{ messages: TaskMessage[]; hasEarlier: boolean }> {
  const supabase = await createClient();
  let query = supabase
    .from("app_team_messages")
    .select(MESSAGE_COLUMNS)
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
    photo: row.avatar_path
      ? `/api/chat/photo?${new URLSearchParams({ path: String(row.avatar_path) })}`
      : null,
    seenAt: row.seen_at ? String(row.seen_at) : null,
    online: Boolean(row.online),
    typing: Boolean(row.is_typing),
  }));
}
