import "server-only";

import { cache } from "react";

import type { Viewer } from "@/data/auth";
import { getTeamDirectory } from "@/data/team";
import { getProjectTags } from "@/data/company";
import { chatPhotoUrl } from "@/lib/chat/people";
import { tagsOf, type Tags } from "@/lib/company/tags";
import type {
  Announcement,
  AnnouncementPerson,
  ConfidentialItem,
} from "@/lib/company/office";
import { readLongDoc } from "@/lib/sales/brief";
import { createClient } from "@/lib/supabase/server";

export const getNewAnnouncements = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.rpc("app_announcements_new");
  return ((data ?? []) as { id: string; body: string }[]).map(
    ({ id, body }) => ({ id, body }),
  );
});

// Everyone an announcement can go to. A client counts once they are on a project.
export async function getAnnouncementPeople(
  viewer: Viewer,
): Promise<AnnouncementPerson[]> {
  const supabase = await createClient();
  const [members, { data }] = await Promise.all([
    getTeamDirectory(viewer),
    viewer.role === "owner"
      ? supabase
          .from("app_client_users")
          .select(
            "id, email, full_name, avatar_path, projects:app_work_project_clients!inner(project_id)",
          )
          .is("archived_at", null)
          .order("full_name")
      : { data: [] },
  ]);
  return [
    ...members
      .filter((member) => member.isActive)
      .map(({ id, fullName, photo }) => ({
        id,
        name: fullName,
        photo,
        client: false,
      })),
    ...(data ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.full_name || row.email),
      photo: chatPhotoUrl(row.avatar_path),
      client: true,
    })),
  ];
}

export async function getAnnouncements(
  people: AnnouncementPerson[],
): Promise<Announcement[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_announcements")
    .select(
      "id, body, created_by, created_at, edited_at, for_team, for_clients, people, starts_on, ends_on, reads:app_announcement_reads(profile_id, read_at)",
    )
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error("The announcements could not be loaded.");
  return data.map((row) => {
    const picked = (row.people ?? []) as string[];
    const got = people.filter(
      ({ id, client }) =>
        id !== row.created_by &&
        ((client ? row.for_clients : row.for_team) || picked.includes(id)),
    );
    const readAt = new Map(
      row.reads.map((read) => [String(read.profile_id), String(read.read_at)]),
    );
    return {
      id: String(row.id),
      body: String(row.body),
      createdAt: String(row.created_at),
      startsOn: String(row.starts_on),
      endsOn: row.ends_on ? String(row.ends_on) : null,
      edited: Boolean(row.edited_at),
      to: { team: row.for_team, clients: row.for_clients, people: picked },
      total: got.length,
      readers: got
        .flatMap(({ id, name, photo }) => {
          const at = readAt.get(id);
          return at ? [{ id, name, photo, readAt: at }] : [];
        })
        .sort((a, b) => Date.parse(a.readAt) - Date.parse(b.readAt)),
    };
  });
}

// What is on this person's dashboard today, for the team and for clients.
export async function getAnnouncementsToday() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("app_announcements_today");
  return ((data ?? []) as { id: string; body: string }[]).map(
    ({ id, body }) => ({ id: String(id), body: String(body) }),
  );
}

// Titles and tags only. A value leaves the database when someone opens it.
export async function getConfidential(): Promise<{
  items: ConfidentialItem[];
  tags: Tags;
}> {
  const supabase = await createClient();
  const [projects, items, tags] = await Promise.all([
    getProjectTags(),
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
    tags: tagsOf(
      projects,
      tags.data.map((row) => String(row.name)),
    ),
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

// savedAt: null while nobody wrote it.
export async function getRuleBook() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_rule_book")
    .select("body, updated_at")
    .maybeSingle();
  if (error) throw new Error("The rule book could not be loaded.");
  return {
    body: readLongDoc(data?.body),
    savedAt: data ? String(data.updated_at) : null,
  };
}
