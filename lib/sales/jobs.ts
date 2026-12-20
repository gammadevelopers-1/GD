export const JOB_REGIONS = ["us", "uk", "eu", "world"] as const;
export type JobRegion = (typeof JOB_REGIONS)[number];
export const REGION_LABEL: Record<JobRegion, string> = {
  us: "US",
  uk: "UK",
  eu: "EU",
  world: "Worldwide",
};

export const JOB_KINDS = [
  "full",
  "front",
  "back",
  "mobile",
  "ai",
  "devops",
  "qa",
  "design",
  "software",
] as const;
export type JobKind = (typeof JOB_KINDS)[number];
export const KIND_LABEL: Record<JobKind, string> = {
  full: "Full stack",
  front: "Front end",
  back: "Back end",
  mobile: "Mobile",
  ai: "AI and data",
  devops: "Cloud and DevOps",
  qa: "Testing",
  design: "Design",
  software: "Other software",
};

export const JOB_SOURCES = [
  "himalayas",
  "weworkremotely",
  "jobspresso",
  "ycombinator",
  "linkedin",
  "indeed",
  "wellfound",
] as const;
export type JobSource = (typeof JOB_SOURCES)[number];

// These three come from Google's job search and need JSEARCH_API_KEY.
export const KEYED_SOURCES = ["linkedin", "indeed", "wellfound"] as const;
export type KeyedSource = (typeof KEYED_SOURCES)[number];

export const SOURCE_LABEL: Record<JobSource, string> = {
  himalayas: "Himalayas",
  weworkremotely: "We Work Remotely",
  jobspresso: "Jobspresso",
  ycombinator: "YC startups",
  linkedin: "LinkedIn",
  indeed: "Indeed",
  wellfound: "Wellfound",
};
export const SOURCE_COLOR: Record<JobSource, number> = {
  himalayas: 0,
  weworkremotely: 2,
  jobspresso: 4,
  ycombinator: 9,
  linkedin: 5,
  indeed: 1,
  wellfound: 7,
};

export type Job = {
  id: string;
  source: JobSource;
  title: string;
  company: string;
  url: string;
  place: string;
  kind: JobKind;
  pay: string;
  postedAt: string;
};

export type JobBoard = {
  source: JobSource;
  okAt: string | null;
  problem: string | null;
};

export type JobList = { total: number; rows: Job[]; boards: JobBoard[] };

export type JobFilters = {
  search: string;
  region: JobRegion | null;
  kind: JobKind | null;
  source: JobSource | null;
};

export const NO_JOB_FILTERS: JobFilters = {
  search: "",
  region: null,
  kind: null,
  source: null,
};

export const filled = (filters: JobFilters) =>
  Object.fromEntries(
    Object.entries(filters).filter(([, value]) => Boolean(value)),
  );

export const JOBS_PATH = "/sales/jobs";
export const JOBS_PER_PAGE = 50;

const oneOf = <T extends string>(list: readonly T[], value: string) =>
  list.find((item) => item === value) ?? null;

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? "";

export function readJobFilters(params: Params): JobFilters {
  return {
    search: first(params.q).slice(0, 80),
    region: oneOf(JOB_REGIONS, first(params.region)),
    kind: oneOf(JOB_KINDS, first(params.kind)),
    source: oneOf(JOB_SOURCES, first(params.source)),
  };
}

export function jobsLink(filters: JobFilters, page = 1) {
  const params = new URLSearchParams();
  if (filters.search) params.set("q", filters.search);
  for (const key of ["region", "kind", "source"] as const) {
    const value = filters[key];
    if (value) params.set(key, value);
  }
  if (page > 1) params.set("page", String(page));
  return params.size ? `${JOBS_PATH}?${params}` : JOBS_PATH;
}

const KIND_WORDS: Record<JobKind, { words: string; wellfound: string }> = {
  full: { words: "full stack developer", wellfound: "full-stack-engineer" },
  front: { words: "frontend developer", wellfound: "frontend-engineer" },
  back: { words: "backend developer", wellfound: "backend-engineer" },
  mobile: { words: "mobile developer", wellfound: "mobile-engineer" },
  ai: { words: "AI engineer", wellfound: "machine-learning-engineer" },
  devops: { words: "devops engineer", wellfound: "devops-engineer" },
  qa: { words: "QA engineer", wellfound: "qa-engineer" },
  design: { words: "product designer", wellfound: "designer" },
  software: { words: "software engineer", wellfound: "software-engineer" },
};

const LINKEDIN_PLACE: Record<JobRegion, string> = {
  us: "103644278",
  uk: "101165590",
  eu: "91000000",
  world: "92000000",
};

// The full search on the four sites that do not let us read them directly.
export function otherBoards({ region, kind, search }: JobFilters) {
  const role = KIND_WORDS[kind ?? "software"];
  const words = search || role.words;
  const linkedin = new URLSearchParams({
    keywords: words,
    f_WT: "2",
    f_TPR: "r604800",
    geoId: LINKEDIN_PLACE[region ?? "world"],
  });
  const indeed = new URLSearchParams({ q: words, l: "Remote" });
  const ycRole = kind === "design" ? "designer" : "software-engineer";
  return [
    {
      name: "LinkedIn",
      href: `https://www.linkedin.com/jobs/search/?${linkedin}`,
    },
    {
      name: "Indeed",
      href: `https://${region === "uk" ? "uk" : "www"}.indeed.com/jobs?${indeed}`,
    },
    {
      name: "Wellfound",
      href: `https://wellfound.com/role/r/${role.wellfound}`,
    },
    {
      name: "Work at a Startup",
      href: `https://www.ycombinator.com/jobs/role/${ycRole}/remote`,
    },
  ];
}

export function agoLabel(at: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(at)) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}
