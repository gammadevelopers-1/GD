"use server";

import { requireViewer } from "@/data/auth";
import { isUuid } from "@/lib/projects/validation";
import { createClient } from "@/lib/supabase/server";
import { NOTE_MAX, type PrivateNote } from "@/lib/work/notes";

// The note as it is now, in case it was changed on another device.
export async function loadPrivateNote(id: string): Promise<PrivateNote | null> {
  await requireViewer();
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_private_notes")
    .select("id, body, updated_at")
    .eq("id", id)
    .maybeSingle();
  return data
    ? {
        id: String(data.id),
        body: String(data.body),
        updatedAt: String(data.updated_at),
      }
    : null;
}

export async function savePrivateNote(
  id: string,
  body: string,
): Promise<{ updatedAt: string } | null> {
  await requireViewer();
  const text = String(body ?? "").slice(0, NOTE_MAX);
  if (!isUuid(id) || !text.trim()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_private_notes")
    .upsert({ id, body: text }, { onConflict: "id" })
    .select("updated_at")
    .single();
  return error ? null : { updatedAt: String(data.updated_at) };
}

export async function deletePrivateNote(id: string): Promise<boolean> {
  await requireViewer();
  if (!isUuid(id)) return false;
  const supabase = await createClient();
  const { error } = await supabase
    .from("app_private_notes")
    .delete()
    .eq("id", id);
  return !error;
}
