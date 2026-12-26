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

// Titles and tags only. A value leaves the database when someone opens it.
export async function getConfidential(): Promise<{
  items: ConfidentialItem[];
  tags: string[];
}> {
  const supabase = await createClient();
  const [items, tags] = await Promise.all([
    supabase.from("app_confidential").select("id, title, tags").order("title"),
    supabase.from("app_confidential_tags").select("name").order("created_at"),
  ]);
  if (items.error || tags.error)
    throw new Error("The confidential list could not be loaded.");
  return {
    items: items.data.map((row) => ({
      id: String(row.id),
      title: String(row.title),
      tags: (row.tags ?? []).map(String),
    })),
    tags: tags.data.map((row) => String(row.name)),
  };
}

// Looks inside the values too, but only says which items match.
export async function searchConfidential(
  query: string,
): Promise<(ConfidentialItem & { inValue: boolean })[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_confidential_search", {
    query,
  });
  if (error) throw new Error("The confidential search did not work.");
  return (
    data as { id: string; title: string; tags: string[]; in_value: boolean }[]
  ).map(({ in_value: inValue, ...item }) => ({ ...item, inValue }));
}
