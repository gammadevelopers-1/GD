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
  owner: string | null;
  temperature: Temperature | null;
  stage: Stage | null;
  overdue: boolean;
};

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

export const NO_FILTERS: LeadFilters = {
  search: "",
  profile: null,
  campaign: null,
  owner: null,
  temperature: null,
  stage: null,
  overdue: false,
};

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? "";

const uuid = (value: string | string[] | undefined) =>
  isUuid(first(value)) ? first(value) : null;

export function readFilters(params: Params): LeadFilters {
  const temperature = first(params.temperature);
  const stage = first(params.stage);
  return {
    search: first(params.q).slice(0, 80),
    profile: uuid(params.profile),
    campaign: uuid(params.campaign),
    owner: uuid(params.owner),
    temperature: isTemperature(temperature) ? temperature : null,
    stage: isStage(stage) ? stage : null,
    overdue: first(params.overdue) === "1",
  };
}

export function readSort(params: Params): LeadSort {
  const sort = first(params.sort);
  return sort in LEAD_SORTS ? (sort as LeadSort) : "newest";
}

export function readSize(params: Params) {
  const size = Number(first(params.size));
  return (PAGE_SIZES as readonly number[]).includes(size) ? size : PAGE_SIZE;
}

export function readPage(params: Params) {
  const page = Number(first(params.page));
  return Number.isInteger(page) && page > 1 ? Math.min(page, 10_000) : 1;
}

export function filterParams(filters: LeadFilters) {
  const params = new URLSearchParams();
  if (filters.search) params.set("q", filters.search);
  for (const key of [
    "profile",
    "campaign",
    "owner",
    "temperature",
    "stage",
  ] as const) {
    const value = filters[key];
    if (value) params.set(key, value);
  }
  if (filters.overdue) params.set("overdue", "1");
  return params;
}

export function filtersForDb(filters: LeadFilters) {
  return Object.fromEntries(
    Object.entries(filters).filter(([, value]) => Boolean(value)),
  );
}
