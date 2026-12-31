import "server-only";

import { headers } from "next/headers";

import { configuredOrigin } from "@/lib/site/origin";
import { createClient } from "@/lib/supabase/server";
import { adminRpc } from "@/lib/supabase/admin";
import type { ApplicationStatus, CvType } from "@/lib/hiring/fields";

export type HiringResult<T = null> =
  { ok: true; data: T } | { ok: false; message: string };

export type CampaignRow = {
  id: string;
  slug: string;
  title: string;
  location: string;
  workType: string;
  about: string;
  question: string;
  isOpen: boolean;
  createdAt: string;
  applications: number;
  fresh: number;
  // May change applicants' status: the Hiring tab with Write, or their own
  // access to this campaign with "can change".
  mayChange: boolean;
};

export type AccessRow = {
  id: string;
  kind: "team" | "outside";
  personId: string;
  fullName: string;
  email: string;
  canChange: boolean;
  signedIn: boolean;
};

export type HiringPerson = { id: string; name: string; email: string };

// Who is looking: their account id, and whether they run the whole Hiring tab.
export type HiringScope = { personId: string; manages: boolean };

export type ApplicationRow = {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  city: string;
  link: string;
  note: string;
  cvName: string;
  cvSize: number;
  cvType: CvType;
  status: ApplicationStatus;
  createdAt: string;
};

export type PublicRole = {
  id: string;
  slug: string;
  title: string;
  location: string;
  workType: string;
  about: string;
  question: string;
  isOpen: boolean;
};

export type OpenRole = {
  slug: string;
  title: string;
  location: string;
  workType: string;
};

const CAMPAIGN_FIELDS =
  "id, slug, title, location, work_type, about, question, is_open, created_at";

type CampaignRecord = {
  id: string;
  slug: string;
  title: string;
  location: string;
  work_type: string;
  about: string;
  question: string;
  is_open: boolean;
  created_at: string;
};

const toCampaign = (
  row: CampaignRecord,
  counts: { applications: number; fresh: number },
  mayChange: boolean,
): CampaignRow => ({
  id: row.id,
  slug: row.slug,
  title: row.title,
  location: row.location,
  workType: row.work_type,
  about: row.about,
  question: row.question ?? "",
  isOpen: row.is_open,
  createdAt: row.created_at,
  ...counts,
  mayChange,
});

// The campaigns this person was given that let them change status.
async function changeable(scope: HiringScope): Promise<Set<string> | "all"> {
  if (scope.manages) return "all";
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_hiring_access")
    .select("campaign_id")
    .or(`profile_id.eq.${scope.personId},client_user_id.eq.${scope.personId}`)
    .eq("can_change", true);
  return new Set((data ?? []).map((row) => String(row.campaign_id)));
}

const allowed = (set: Set<string> | "all", id: string) =>
  set === "all" || set.has(id);

// Row rules decide which campaigns come back: all of them for the Hiring tab,
// only the given ones for everybody else.
export async function getCampaigns(scope: HiringScope): Promise<CampaignRow[]> {
  const supabase = await createClient();
  const [{ data: campaigns }, { data: applications }, mine] = await Promise.all(
    [
      supabase
        .from("app_hiring_campaigns")
        .select(CAMPAIGN_FIELDS)
        .order("created_at", { ascending: false }),
      supabase.from("app_hiring_applications").select("campaign_id, status"),
      changeable(scope),
    ],
  );

  const counts = new Map<string, { applications: number; fresh: number }>();
  for (const row of applications ?? []) {
    const count = counts.get(row.campaign_id) ?? { applications: 0, fresh: 0 };
    count.applications += 1;
    if (row.status === "new") count.fresh += 1;
    counts.set(row.campaign_id, count);
  }

  return ((campaigns ?? []) as CampaignRecord[]).map((row) =>
    toCampaign(
      row,
      counts.get(row.id) ?? { applications: 0, fresh: 0 },
      allowed(mine, row.id),
    ),
  );
}

export async function getCampaign(
  id: string,
  scope: HiringScope,
): Promise<{
  campaign: CampaignRow;
  applications: ApplicationRow[];
} | null> {
  const supabase = await createClient();
  const [{ data: campaign }, { data: applications }, mine] = await Promise.all([
    supabase
      .from("app_hiring_campaigns")
      .select(CAMPAIGN_FIELDS)
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("app_hiring_applications")
      .select(
        "id, full_name, email, phone, city, link, note, cv_name, cv_size, cv_type, status, created_at",
      )
      .eq("campaign_id", id)
      .order("created_at", { ascending: false }),
    changeable(scope),
  ]);
  if (!campaign) return null;

  const rows: ApplicationRow[] = (applications ?? []).map((row) => ({
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    city: row.city,
    link: row.link,
    note: row.note,
    cvName: row.cv_name,
    cvSize: row.cv_size,
    cvType: row.cv_type as CvType,
    status: row.status as ApplicationStatus,
    createdAt: row.created_at,
  }));

  return {
    campaign: toCampaign(
      campaign as CampaignRecord,
      {
        applications: rows.length,
        fresh: rows.filter((row) => row.status === "new").length,
      },
      allowed(mine, id),
    ),
    applications: rows,
  };
}

// Who was given this campaign. Empty for anyone without the Hiring tab.
export async function getCampaignAccess(id: string): Promise<AccessRow[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("app_hiring_access_list", {
    campaign: id,
  });
  if (!Array.isArray(data)) return [];
  return data.map((row: Record<string, unknown>) => ({
    id: String(row.id),
    kind: row.kind === "team" ? ("team" as const) : ("outside" as const),
    personId: String(row.person_id),
    fullName: String(row.full_name ?? ""),
    email: String(row.email ?? ""),
    canChange: Boolean(row.can_change),
    signedIn: Boolean(row.signed_in),
  }));
}

// Team members who can be given a campaign. The Super Admin sees them all already.
export async function getHiringPeople(): Promise<HiringPerson[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_profiles")
    .select("id, full_name, email, role, member_type")
    .eq("is_active", true)
    .is("archived_at", null)
    .order("full_name");
  return (data ?? [])
    .filter((row) => !(row.role === "owner" && row.member_type !== "admin"))
    .map((row) => ({
      id: String(row.id),
      name: String(row.full_name),
      email: String(row.email ?? ""),
    }));
}

// For the public careers pages. Read by the server, never by the browser.

export async function getOpenRoles(): Promise<OpenRole[]> {
  const result = await adminRpc("app_hiring_open_roles", {});
  if (!result.ok || !Array.isArray(result.data)) return [];
  return (result.data as Record<string, string>[]).map((row) => ({
    slug: row.slug,
    title: row.title,
    location: row.location,
    workType: row.work_type,
  }));
}

export async function getPublicRole(slug: string): Promise<PublicRole | null> {
  if (!/^[a-z0-9-]{3,90}$/.test(slug)) return null;
  const result = await adminRpc("app_hiring_role", { wanted: slug });
  if (!result.ok || !result.data) return null;
  const row = result.data as Record<string, unknown>;
  return {
    id: String(row.id),
    slug: String(row.slug),
    title: String(row.title),
    location: String(row.location ?? ""),
    workType: String(row.work_type ?? ""),
    about: String(row.about ?? ""),
    question: String(row.question ?? ""),
    isOpen: Boolean(row.is_open),
  };
}

// Where the public careers links point: the site's own address.
export async function publicOrigin() {
  const configured = configuredOrigin();
  if (configured) return configured;
  const list = await headers();
  const host = list.get("host");
  if (!host) return "";
  const proto = list.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}
