import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Viewer } from "@/data/auth";
import { photoUrl } from "@/data/profile";
import { toTeamRole, type TeamRole } from "@/lib/team/records";
import { readTabAccess, type TabAccess } from "@/lib/team/tabs";

export type TeamAccountState = "active" | "invited" | "created" | "archived";

export type TeamMember = {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string | null;
  role: TeamRole;
  photo: string | null;
  tabs: TabAccess;
  isActive: boolean;
  archivedAt: string | null;
  invitedAt: string | null;
  activatedAt: string | null;
  createdAt: string;
  state: TeamAccountState;
};

export type TeamPerson = TeamMember & {
  deleteBlocker: string | null;
};

export const MEMBER_COLUMNS =
  "id, first_name, last_name, full_name, email, role, member_type, avatar_path, tab_access, is_active, archived_at, invited_at, activated_at, created_at";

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
  return {
    id: String(row.id),
    firstName: String(row.first_name ?? ""),
    lastName: String(row.last_name ?? ""),
    fullName: String(row.full_name),
    email: row.email ? String(row.email) : null,
    role: toTeamRole(row.role, row.member_type),
    photo: row.avatar_path ? photoUrl(String(row.avatar_path)) : null,
    tabs: readTabAccess(row.tab_access),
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

export const getTeamPerson = cache(
  async (profileId: string, viewer: Viewer): Promise<TeamPerson | null> => {
    if (viewer.role !== "owner") return null;

    const supabase = await createClient();

    const { data: profile } = await supabase
      .from("app_profiles")
      .select(MEMBER_COLUMNS)
      .eq("id", profileId)
      .maybeSingle();

    if (!profile) return null;

    const blockerResult = await supabase.rpc("app_team_member_deletable", {
      target: profileId,
    });

    return {
      ...toMember(profile),
      deleteBlocker: blockerResult.data
        ? String(blockerResult.data)
        : blockerResult.error
          ? "that could not be checked"
          : null,
    };
  },
);
