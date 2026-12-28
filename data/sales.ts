import "server-only";

import { cache } from "react";
import { forbidden, redirect } from "next/navigation";

import { requireViewer } from "@/data/auth";
import {
  filtersForDb,
  PAGE_SIZE,
  type LeadFilters,
  type LeadSort,
} from "@/lib/sales/filters";
import type { MeetingFilters } from "@/lib/sales/meeting-filters";
import {
  filled,
  JOBS_PER_PAGE,
  type JobFilters,
  type JobList,
} from "@/lib/sales/jobs";
import { canSee } from "@/lib/team/tabs";
import type {
  AccessRow,
  Board,
  CalendarWeek,
  CallPage,
  CampaignRow,
  ImportMatch,
  ImportRun,
  MeetingList,
  MeetingTab,
  Person,
  PersonPage,
  SalesAccess,
  SalesDashboard,
  SalesOptions,
  Soon,
  TodayData,
  WarmLead,
} from "@/lib/sales/types";
import { createClient } from "@/lib/supabase/server";

const NO_ACCESS: SalesAccess = {
  use: false,
  write: false,
  setup: false,
  review: false,
  owner: false,
};

async function rpc(fn: string, args: Record<string, unknown> = {}) {
  const supabase = await createClient();
  return supabase.rpc(fn, args);
}

async function read<T>(
  fn: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const { data, error } = await rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as T;
}

export const getSalesAccess = cache(
  async (): Promise<SalesAccess & { ready: boolean }> => {
    const { data, error } = await rpc("app_sales_access");
    if (error) return { ...NO_ACCESS, ready: false };
    return { ...(data as SalesAccess), ready: true };
  },
);

export async function requireSales(
  need: "use" | "setup" | "review" = "use",
  tab?: string,
) {
  const [viewer, access] = await Promise.all([
    requireViewer(),
    getSalesAccess(),
  ]);
  if (tab && !canSee(viewer, tab)) redirect("/dashboard");
  if (!access[need]) forbidden();
  return { viewer, access };
}

export const getSalesOptions = cache(() =>
  read<SalesOptions>("app_sales_options"),
);

// who: only for a Super Admin, to look at one person. Everyone else always gets their own.
export const getCalendarWeek = (
  from: string,
  to: string,
  who: string | null = null,
) =>
  read<CalendarWeek>("app_sales_calendar", { from_at: from, to_at: to, who });

export const getPerson = cache((id: string) =>
  read<PersonPage | null>("app_sales_person", { target: id }),
);

export const getCall = cache((id: string) =>
  read<CallPage | null>("app_sales_meeting", { target: id }),
);

export const getToday = (who: string | null = null) =>
  read<TodayData>("app_sales_today", { who });

export const getMeetings = (
  tab: MeetingTab,
  filters: MeetingFilters,
  skip = 0,
) =>
  read<MeetingList>("app_sales_meeting_list", {
    tab,
    filters: filled(filters),
    skip,
    take: PAGE_SIZE,
  });

// Null for someone without the Alerts or Meetings tab.
export const getSoon = cache(async () => {
  const { data } = await rpc("app_sales_soon");
  return data ? { soon: data as Soon, start: Date.now() } : null;
});

export const getWarmLeads = (filters: LeadFilters, skip = 0) =>
  read<{ total: number; overdue: number; rows: WarmLead[] }>(
    "app_sales_warm_leads",
    { filters: filtersForDb(filters), skip, take: PAGE_SIZE },
  );

export const getBoard = (filters: LeadFilters) =>
  read<Board>("app_sales_board", { filters: filtersForDb(filters) });

export const getLeads = (
  filters: LeadFilters,
  sort: LeadSort,
  skip = 0,
  take = PAGE_SIZE,
) =>
  read<{ total: number; dormant: number; rows: Person[] }>("app_sales_leads", {
    filters: filtersForDb(filters),
    sort,
    skip,
    take,
  });

export const getSalesDashboard = (since: string | null) =>
  read<SalesDashboard>("app_sales_dashboard", { since });

export const getJobs = (filters: JobFilters, page: number) =>
  read<JobList>("app_sales_job_list", {
    filters: filled(filters),
    skip: (page - 1) * JOBS_PER_PAGE,
    take: JOBS_PER_PAGE,
  });

export const getImports = () => read<ImportRun[]>("app_sales_imports");

export const getCampaigns = (who: string | null = null) =>
  read<CampaignRow[]>("app_sales_campaign_list", { who });

export const getAccessRows = () => read<AccessRow[]>("app_sales_team");

export const findPeople = (
  query: string,
  campaign: string | null,
  skip: number,
  take: number,
) => read<Person[]>("app_sales_find", { query, campaign, skip, take });

export const importMatches = (urls: string[], ids: string[]) =>
  read<ImportMatch[]>("app_sales_import_matches", { urls, ids });

export const getFilePath = (id: string) =>
  read<string | null>("app_sales_file_path", { target: id });

export type SalesResult<T = null> =
  { ok: true; data: T } | { ok: false; message: string; existingId?: string };

export async function write<T = null>(
  fn: string,
  args: Record<string, unknown>,
): Promise<SalesResult<T>> {
  const { data, error } = await rpc(fn, args);
  if (!error) return { ok: true, data: data as T };

  const twin = /^person_exists:([0-9a-f-]{36}):?(.*)$/.exec(error.message);
  if (twin)
    return {
      ok: false,
      message: twin[2] || "This LinkedIn profile already has a page.",
      existingId: twin[1],
    };
  if (error.code === "P0001" || error.code === "42501")
    return { ok: false, message: error.message };
  if (error.code?.startsWith("23") || error.code?.startsWith("22"))
    return { ok: false, message: "Something in the form is not valid." };
  console.error(`[sales] ${fn}`, error.message);
  return { ok: false, message: "That did not save. Try again." };
}
