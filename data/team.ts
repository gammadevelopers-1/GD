import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Viewer } from "@/data/auth";
import type { InviteDraft } from "@/app/(admin)/team/actions";
import { photoUrl } from "@/data/profile";
import { resolveLinkBase } from "@/lib/invites/base-url";
import { buildInviteEmail } from "@/lib/team/invite-email";
import { toTeamRole, type TeamRole } from "@/lib/team/records";
import { tabsOf, type TabAccess } from "@/lib/team/tabs";

export type TeamAccountState = "active" | "invited" | "created" | "archived";

export type TeamMember = {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string | null;
  role: TeamRole;
  jobTitle: string | null;
  photo: string | null;
  tabs: TabAccess;
  isActive: boolean;
  archivedAt: string | null;
  invitedAt: string | null;
  activatedAt: string | null;
  createdAt: string;
  state: TeamAccountState;
};

export type TeamPerson = TeamMember;

export const MEMBER_COLUMNS =
  "id, first_name, last_name, full_name, email, role, member_type, job_title, avatar_path, tab_access, is_active, archived_at, invited_at, activated_at, created_at";

function accountState(row: {
  archived_at: unknown;
  is_active: unknown;
  activated_at: unknown;
  invited_at: unknown;
}): TeamAccountState {
  if (row.archived_at || !row.is_active) return "archived";
  if (row.activated_at) return "active";
  if (row.invited_at) return "invited";
  return "created";
}

export function toMember(row: Record<string, unknown>): TeamMember {
  const role = toTeamRole(row.role, row.member_type);
  return {
    id: String(row.id),
    firstName: String(row.first_name ?? ""),
    lastName: String(row.last_name ?? ""),
    fullName: String(row.full_name),
    email: row.email ? String(row.email) : null,
    role,
    jobTitle: row.job_title ? String(row.job_title) : null,
    photo: row.avatar_path ? photoUrl(String(row.avatar_path)) : null,
    tabs: tabsOf(role, row.tab_access),
    isActive: Boolean(row.is_active),
    archivedAt: row.archived_at ? String(row.archived_at) : null,
    invitedAt: row.invited_at ? String(row.invited_at) : null,
    activatedAt: row.activated_at ? String(row.activated_at) : null,
    createdAt: String(row.created_at),
    state: accountState(
      row as {
        archived_at: unknown;
        is_active: unknown;
        activated_at: unknown;
        invited_at: unknown;
      },
    ),
  };
}

export const getTeamDirectory = cache(
  async (viewer: Viewer): Promise<TeamMember[]> => {
    if (viewer.role !== "owner") return [];

    const supabase = await createClient();
    const { data } = await supabase
      .from("app_profiles")
      .select(MEMBER_COLUMNS)
      .order("full_name");
    return (data ?? []).map(toMember);
  },
);

// The email with the password link, ready to send, for each person.
export async function getInviteDrafts(viewer: Viewer, members: TeamMember[]) {
  const base = await resolveLinkBase();
  return Object.fromEntries(
    members.map(({ id, fullName, email, role }): [string, InviteDraft] => [
      id,
      {
        profileId: id,
        fullName,
        email: email ?? "",
        ...buildInviteEmail({
          fullName,
          role,
          invitedBy: viewer.fullName,
          origin: base.ok ? base.origin : null,
        }),
      },
    ]),
  );
}

export const getTeamPerson = cache(
  async (profileId: string, viewer: Viewer): Promise<TeamPerson | null> => {
    if (viewer.role !== "owner") return null;

    const supabase = await createClient();

    const { data: profile } = await supabase
      .from("app_profiles")
      .select(MEMBER_COLUMNS)
      .eq("id", profileId)
      .maybeSingle();

    return profile ? toMember(profile) : null;
  },
);
