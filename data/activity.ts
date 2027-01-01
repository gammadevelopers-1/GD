import "server-only";

import { idsIn, type ActivityRow, type Names } from "@/lib/activity/describe";
import { createClient } from "@/lib/supabase/server";

// The activity log (202701010005). The database returns nothing to anyone
// but the log readers, so these simply come back empty for everyone else.

export const AREAS = [
  "Account",
  "Tasks",
  "Projects",
  "Hiring",
  "Sales",
  "Clients",
  "Team",
  "Chat",
  "Announcements",
  "Planning",
  "Finances",
  "Contracts",
  "Bookings",
  "Website",
  "Company",
  "Confidential",
  "Rule book",
  "Notes",
  "Other",
] as const;

export type ActivityFilters = {
  person: string | null;
  area: string | null;
  search: string | null;
  before: number | null;
};

const PAGE = 100;

export async function canReadActivity() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("app_activity_can_read");
  return data === true;
}

export async function getActivity(filters: ActivityFilters): Promise<{
  rows: ActivityRow[];
  names: Names;
  people: { id: string; name: string; outside: boolean }[];
  more: boolean;
}> {
  const supabase = await createClient();
  const [{ data: listed }, { data: people }] = await Promise.all([
    supabase.rpc("app_activity_list", {
      before_id: filters.before,
      person: filters.person,
      area_name: filters.area,
      search: filters.search,
      lim: PAGE + 1,
    }),
    supabase.rpc("app_activity_people"),
  ]);
  const all = ((listed ?? []) as ActivityRow[]).map((row) => ({
    ...row,
    changes: row.changes ?? {},
    details: row.details ?? {},
  }));
  const rows = all.slice(0, PAGE);
  const ids = idsIn(rows);
  const { data: names } = ids.length
    ? await supabase.rpc("app_activity_names", { ids })
    : { data: {} };
  return {
    rows,
    names: (names ?? {}) as Names,
    people: (people ?? []) as { id: string; name: string; outside: boolean }[],
    more: all.length > PAGE,
  };
}
