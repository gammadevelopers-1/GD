import {
  isStage,
  isTemperature,
  type Stage,
  type Temperature,
} from "@/lib/sales/stages";
import { isUuid } from "@/lib/projects/validation";

export type LeadFilters = {
  search: string;
  profile: string | null;
  campaign: string | null;
  temperature: Temperature | null;
  stage: Stage | null;
  owner: string | null;
  // Only on Warm leads.
  follow: Follow | null;
  // Only leads that did not show up and have no new time yet.
  missed: "yes" | null;
};

export const FOLLOWS = {
  overdue: "Overdue",
  today: "Today",
  week: "Next 7 days",
  none: "Not set",
} as const;
export type Follow = keyof typeof FOLLOWS;

export const isFollow = (value: unknown): value is Follow =>
  typeof value === "string" && Object.hasOwn(FOLLOWS, value);

export const LEAD_SORTS = {
  newest: "Newest first",
  moved: "Last moved",
  name: "Name",
  company: "Company",
  stage: "Stage",
} as const;
export type LeadSort = keyof typeof LEAD_SORTS;

export const PAGE_SIZE = 50;
export const PAGE_SIZES = [50, 100, 250, 500] as const;
export const SIZE_COOKIE = "leads_per_page";

export const NO_FILTERS: LeadFilters = {
  search: "",
  profile: null,
  campaign: null,
  temperature: null,
  stage: null,
  owner: null,
  follow: null,
  missed: null,
};

export type Params = Record<string, string | string[] | undefined>;

export const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? "";

export const uuidParam = (value: string | string[] | undefined) =>
  isUuid(first(value)) ? first(value) : null;

export function readFilters(params: Params): LeadFilters {
  const temperature = first(params.temperature);
  const stage = first(params.stage);
  const follow = first(params.follow);
  return {
    search: first(params.q).slice(0, 80),
    profile: uuidParam(params.profile),
    campaign: uuidParam(params.campaign),
    temperature: isTemperature(temperature) ? temperature : null,
    stage: isStage(stage) ? stage : null,
    owner: uuidParam(params.owner),
    follow: isFollow(follow) ? follow : null,
    missed: first(params.missed) === "yes" ? "yes" : null,
  };
}

export function readSort(params: Params): LeadSort {
  const sort = first(params.sort);
  return sort in LEAD_SORTS ? (sort as LeadSort) : "newest";
}

// The size in the link, or the one picked last time on this device.
export function readSize(params: Params, saved = "") {
  const size = Number(first(params.size) || saved);
  return (PAGE_SIZES as readonly number[]).includes(size) ? size : PAGE_SIZE;
}

export function readPage(params: Params) {
  const page = Number(first(params.page));
  return Number.isInteger(page) && page > 1 ? Math.min(page, 10_000) : 1;
}

export function filterParams(filters: LeadFilters) {
  const params = new URLSearchParams();
  if (filters.search) params.set("q", filters.search);
  for (const [key, value] of Object.entries(filters))
    if (value && key !== "search") params.set(key, value);
  return params;
}

export function filtersForDb(filters: LeadFilters) {
  return Object.fromEntries(
    Object.entries(filters).filter(([, value]) => Boolean(value)),
  );
}
