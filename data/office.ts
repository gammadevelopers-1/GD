import "server-only";

import { cache } from "react";

import type { Viewer } from "@/data/auth";
import { getTeamDirectory } from "@/data/team";
import type {
  Announcement,
  ConfidentialFolder,
  ConfidentialItem,
} from "@/lib/company/office";
import { createClient } from "@/lib/supabase/server";

export const getNewAnnouncements = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.rpc("app_announcements_new");
  return ((data ?? []) as { id: string; body: string }[]).map(
    ({ id, body }) => ({ id, body }),
  );
});

export async function getAnnouncements(
  viewer: Viewer,
): Promise<Announcement[]> {
  const supabase = await createClient();
  const [{ data, error }, members] = await Promise.all([
    supabase
      .from("app_announcements")
      .select(
        "id, body, created_by, created_at, reads:app_announcement_reads(profile_id, read_at)",
      )
      .order("created_at", { ascending: false })
      .limit(200),
    getTeamDirectory(viewer),
  ]);
  if (error) throw new Error("The announcements could not be loaded.");
  const active = members.filter((member) => member.isActive);
  return data.map((row) => {
    const team = active.filter((member) => member.id !== row.created_by);
    const readAt = new Map(
      row.reads.map((read) => [String(read.profile_id), String(read.read_at)]),
    );
    return {
      id: String(row.id),
      body: String(row.body),
      createdAt: String(row.created_at),
      team: team.length,
      readers: team
        .flatMap(({ id, fullName, photo }) => {
          const at = readAt.get(id);
          return at ? [{ id, name: fullName, photo, readAt: at }] : [];
        })
        .sort((a, b) => Date.parse(a.readAt) - Date.parse(b.readAt)),
    };
  });
}

// Titles only. A value leaves the database when someone opens it.
export async function getConfidential(): Promise<{
  folders: ConfidentialFolder[];
  items: ConfidentialItem[];
}> {
  const supabase = await createClient();
  const [folders, items] = await Promise.all([
    supabase.from("app_confidential_folders").select("id, name, parent_id"),
    supabase
      .from("app_confidential")
      .select("id, title, folder_id, updated_at")
      .order("title"),
  ]);
  if (folders.error || items.error)
    throw new Error("The confidential list could not be loaded.");
  return {
    folders: folders.data.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      parentId: row.parent_id ? String(row.parent_id) : null,
    })),
    items: items.data.map((row) => ({
      id: String(row.id),
      title: String(row.title),
      folderId: row.folder_id ? String(row.folder_id) : null,
      updatedAt: String(row.updated_at),
    })),
  };
}
