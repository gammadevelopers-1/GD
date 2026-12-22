import "server-only";

import { MESSAGE_COLUMNS, toMessage } from "@/data/work";
import { createClient } from "@/lib/supabase/server";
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

export async function getTeamChatPeople(): Promise<
  { id: string; name: string }[]
> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("app_team_chat_people");
  return (data ?? []) as { id: string; name: string }[];
}
