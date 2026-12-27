import { first, uuidParam, type Params } from "@/lib/sales/filters";
import { DEALS, type Deal } from "@/lib/sales/result";
import type { MeetingTab } from "@/lib/sales/types";

export const MEETING_TABS: Record<MeetingTab, string> = {
  action: "Needs action",
  upcoming: "Upcoming",
  no_show: "No shows",
  all: "All",
};

export const MEETING_RESULTS = {
  waiting: "No result yet",
  done: "Done",
  no_show: "No show",
  cancelled: "Cancelled",
} as const;
export type MeetingResult = keyof typeof MEETING_RESULTS;

export type MeetingFilters = {
  search: string;
  owner: string | null;
  host: string | null;
  campaign: string | null;
  kind: Deal | null;
  result: MeetingResult | null;
  noNext: "yes" | null;
};

export const NO_MEETING_FILTERS: MeetingFilters = {
  search: "",
  owner: null,
  host: null,
  campaign: null,
  kind: null,
  result: null,
  noNext: null,
};

export const readMeetingTab = (params: Params): MeetingTab => {
  const tab = first(params.tab);
  return Object.hasOwn(MEETING_TABS, tab) ? (tab as MeetingTab) : "action";
};

export function readMeetingFilters(params: Params): MeetingFilters {
  const kind = first(params.kind);
  const result = first(params.result);
  return {
    search: first(params.q).slice(0, 80),
    owner: uuidParam(params.owner),
    host: uuidParam(params.host),
    campaign: uuidParam(params.campaign),
    kind: Object.hasOwn(DEALS, kind) ? (kind as Deal) : null,
    result: Object.hasOwn(MEETING_RESULTS, result)
      ? (result as MeetingResult)
      : null,
    noNext: first(params.noNext) === "yes" ? "yes" : null,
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
