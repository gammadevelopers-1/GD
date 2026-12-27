import { first, uuidParam, type Params } from "@/lib/sales/filters";
import type { MeetingTab } from "@/lib/sales/types";

export const MEETING_TABS: Record<MeetingTab, string> = {
  action: "Needs action",
  upcoming: "Upcoming",
  no_show: "No shows",
  all: "All",
};

export type MeetingFilters = {
  search: string;
  owner: string | null;
  campaign: string | null;
};

export const readMeetingTab = (params: Params): MeetingTab => {
  const tab = first(params.tab);
  return Object.hasOwn(MEETING_TABS, tab) ? (tab as MeetingTab) : "action";
};

export function readMeetingFilters(params: Params): MeetingFilters {
  return {
    search: first(params.q).slice(0, 80),
    owner: uuidParam(params.owner),
    campaign: uuidParam(params.campaign),
  };
}

export function meetingParams(tab: MeetingTab, filters: MeetingFilters) {
  const params = new URLSearchParams();
  if (tab !== "action") params.set("tab", tab);
  if (filters.search) params.set("q", filters.search);
  for (const [key, value] of Object.entries(filters))
    if (value && key !== "search") params.set(key, value);
  return params;
}
