import "server-only";

import { cache } from "react";
import { forbidden, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { hasSupabaseConfig } from "@/lib/supabase/config";
import {
  canChange,
  canSee,
  GIVEN_TABS,
  tabsOf,
  type TabAccess,
} from "@/lib/team/tabs";
import { toTeamRole } from "@/lib/team/records";

export type AppRole = "owner" | "member" | "finance";

export type Viewer = {
  id: string;
  email: string;
  fullName: string;
  displayName: string | null;
  avatarPath: string | null;
  // An Admin is an owner too. Only the Super Admin manages accounts.
  role: AppRole;
  superAdmin: boolean;
  tabs: TabAccess;
  // Given single hiring campaigns (see canSee).
  campaignAccess: boolean;
  initials: string;
};

// Used only while the live database does not have tab_access yet.
function tabsBefore(profile: Record<string, unknown>) {
  return Object.fromEntries(
    GIVEN_TABS.filter((tab) => !tab.group || profile.sales_access).map(
      (tab) => [tab.key, "write"],
    ),
  );
}

export const getViewer = cache(async (): Promise<Viewer | null> => {
  if (!hasSupabaseConfig()) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;

  if (error || !claims?.sub) return null;

  const { data: profile, error: profileError } = await supabase
    .from("app_profiles")
    .select("*")
    .eq("id", claims.sub)
    .eq("is_active", true)
    .is("archived_at", null)
    .single();

  if (profileError || !profile) return null;

  const fullName = String(profile.full_name);
  const displayName = profile.display_name
    ? String(profile.display_name)
    : null;
  const teamRole = toTeamRole(profile.role, profile.member_type);
  const tabs = tabsOf(teamRole, profile.tab_access ?? tabsBefore(profile));

  let campaignAccess = false;
  if (!tabs.hiring) {
    const { data: given } = await supabase
      .from("app_hiring_access")
      .select("id")
      .eq("profile_id", profile.id)
      .limit(1);
    campaignAccess = Boolean(given?.length);
  }

  return {
    id: String(profile.id),
    email: String(profile.email ?? claims.email ?? ""),
    fullName,
    displayName,
    avatarPath: profile.avatar_path ? String(profile.avatar_path) : null,
    role: profile.role as AppRole,
    superAdmin: teamRole === "owner",
    tabs,
    campaignAccess,
    initials: (displayName ?? fullName)
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase(),
  };
});

// This sign in, so other devices can be told apart from this one.
export async function getLoginId() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.session_id;
  return typeof id === "string" ? id : null;
}

export async function requireViewer() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?reason=access");
  return viewer;
}

export async function requireRole(roles: AppRole[]) {
  const viewer = await requireViewer();
  if (!roles.includes(viewer.role)) forbidden();
  return viewer;
}

export async function requireAccounts() {
  const viewer = await requireViewer();
  if (!viewer.superAdmin) forbidden();
  return viewer;
}

export async function requireTab(key: string) {
  const viewer = await requireViewer();
  if (!canSee(viewer, key)) redirect("/dashboard");
  return viewer;
}

export const VIEW_ONLY = "You can look at this, but not change it.";

export async function mayChange(key: string) {
  const viewer = await getViewer();
  return Boolean(viewer && canChange(viewer, key));
}
