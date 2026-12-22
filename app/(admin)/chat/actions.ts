"use server";

import { after } from "next/server";

import { requireViewer } from "@/data/auth";
import { getTeamMessages } from "@/data/team-chat";
import { MESSAGE_COLUMNS, toMessage } from "@/data/work";
import { pushNews } from "@/lib/notifications/push";
import { createClient } from "@/lib/supabase/server";
import type { TaskMessage } from "@/lib/work/tasks";

export async function sendTeamMessage(
  body: string,
): Promise<
  { ok: true; data: { message: TaskMessage } } | { ok: false; error: string }
> {
  await requireViewer();
  const text = String(body ?? "").trim();
  if (!text) return { ok: false, error: "Write a message first." };
  if (text.length > 4000)
    return { ok: false, error: "That message is too long." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_team_messages")
    .insert({ body: text })
    .select(MESSAGE_COLUMNS)
    .single();
  if (error || !data)
    return { ok: false, error: "The message was not sent. Try again." };
  after(pushNews);
  return { ok: true, data: { message: toMessage(data) } };
}

export async function loadTeamMessages(
  since: string | null,
): Promise<TaskMessage[]> {
  await requireViewer();
  const supabase = await createClient();
  let query = supabase
    .from("app_team_messages")
    .select(MESSAGE_COLUMNS)
    .order("created_at", { ascending: true })
    .limit(200);
  if (since && !Number.isNaN(Date.parse(since)))
    query = query.gt("created_at", since);
  const { data } = await query;
  return (data ?? []).map((row) => toMessage(row));
}

export async function loadEarlierTeamMessages(before: string) {
  await requireViewer();
  if (Number.isNaN(Date.parse(before)))
    return { messages: [], hasEarlier: false };
  return getTeamMessages(before);
}

export async function markTeamChatRead(): Promise<number> {
  const viewer = await requireViewer();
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
