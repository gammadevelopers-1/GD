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

export type TeamDocument = {
  id: string;
  documentType: string;
  fileName: string;
  storagePath: string;
  mimeType: string | null;
  sizeBytes: number | null;
  createdAt: string;
  url: string | null;
};

export type TeamPerson = TeamMember & {
  documents: TeamDocument[];
  deleteBlocker: string | null;
};

const MEMBER_COLUMNS =
  "id, first_name, last_name, full_name, email, role, member_type, avatar_path, tab_access, is_active, archived_at, invited_at, activated_at, created_at";

const DOCUMENTS_BUCKET = "app-private-documents";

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

function toMember(row: Record<string, unknown>): TeamMember {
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

    const [documentsResult, blockerResult] = await Promise.all([
      supabase
        .from("app_documents")
        .select(
          "id, document_type, file_name, storage_path, mime_type, size_bytes, created_at",
        )
        .eq("profile_id", profileId)
        .is("archived_at", null)
        .order("created_at", { ascending: false }),
      supabase.rpc("app_team_member_deletable", { target: profileId }),
    ]);

    const documentRows = documentsResult.data ?? [];
    const signed = new Map<string, string>();

    if (documentRows.length) {
      const { data } = await supabase.storage
        .from(DOCUMENTS_BUCKET)
        .createSignedUrls(
          documentRows.map((row) => String(row.storage_path)),
          60 * 10,
        );
      for (const entry of data ?? []) {
        if (entry.path && entry.signedUrl)
          signed.set(entry.path, entry.signedUrl);
      }
    }

    return {
      ...toMember(profile),
      documents: documentRows.map((row) => ({
        id: String(row.id),
        documentType: String(row.document_type),
        fileName: String(row.file_name),
        storagePath: String(row.storage_path),
        mimeType: row.mime_type ? String(row.mime_type) : null,
        sizeBytes:
          row.size_bytes === null || row.size_bytes === undefined
            ? null
            : Number(row.size_bytes),
        createdAt: String(row.created_at),
        url: signed.get(String(row.storage_path)) ?? null,
      })),
      deleteBlocker: blockerResult.data
        ? String(blockerResult.data)
        : blockerResult.error
          ? "that could not be checked"
          : null,
    };
  },
);
