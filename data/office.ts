import "server-only";

import { cache } from "react";

import type { Viewer } from "@/data/auth";
import { getTeamDirectory } from "@/data/team";
import type { Announcement, ConfidentialItem } from "@/lib/company/office";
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
export async function getConfidential(): Promise<ConfidentialItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_confidential")
    .select("id, title, folder, updated_at")
    .order("title");
  if (error) throw new Error("The confidential list could not be loaded.");
  return data.map((row) => ({
    id: String(row.id),
    title: String(row.title),
    folder: row.folder ? String(row.folder) : null,
    updatedAt: String(row.updated_at),
  }));
}
