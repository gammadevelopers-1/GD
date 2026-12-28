import "server-only";

import { createClient } from "@/lib/supabase/server";
import type { PrivateNote } from "@/lib/work/notes";

// The database only gives each person their own notes.
export async function getPrivateNotes(): Promise<PrivateNote[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_private_notes")
    .select("id, body, updated_at")
    .order("updated_at", { ascending: false })
    .limit(300);
  return (data ?? []).map((row) => ({
    id: String(row.id),
    body: String(row.body),
    updatedAt: String(row.updated_at),
  }));
}
