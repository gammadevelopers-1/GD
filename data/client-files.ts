import "server-only";

import type { ClientFile } from "@/lib/clients/files";
import { createClient } from "@/lib/supabase/server";

export async function getClientFiles(projectId: string): Promise<ClientFile[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_client_files")
    .select(
      "id, title, path, name, type, size, added_by, added_by_name, created_at",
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
    addedBy: row.added_by ? String(row.added_by) : null,
    addedByName: String(row.added_by_name),
    createdAt: String(row.created_at),
  }));
}
