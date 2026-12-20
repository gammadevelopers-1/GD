import "server-only";

import {
  googleAsks,
  readGoogle,
  readHimalayas,
  readHiringPage,
  readJobspresso,
  readWeWorkRemotely,
  type GoogleJob,
  type HimalayasJob,
  type HiringSystem,
  type JobDraft,
} from "@/lib/sales/job-feeds";
import {
  KEYED_SOURCES,
  SOURCE_LABEL,
  type JobSource,
  type KeyedSource,
} from "@/lib/sales/jobs";
import { YC_BOARDS } from "@/lib/sales/yc-boards";
import { adminRpc } from "@/lib/supabase/admin";

const HIMALAYAS = "https://himalayas.app/jobs/api";
const WWR = "https://weworkremotely.com/categories/remote-";
const WWR_PARTS = [
  "full-stack-programming",
  "back-end-programming",
  "front-end-programming",
  "programming",
  "devops-sysadmin",
  "design",
];
const JOBSPRESSO = "https://jobspresso.co/jobs/feed/";
const JSEARCH = "https://api.openwebninja.com/jsearch/search-v2";
const HIRING_PAGE: Record<HiringSystem, (board: string) => string> = {
  ashby: (board) => `https://api.ashbyhq.com/posting-api/job-board/${board}`,
  greenhouse: (board) =>
    `https://boards-api.greenhouse.io/v1/boards/${board}/jobs`,
  lever: (board) => `https://api.lever.co/v0/postings/${board}?mode=json`,
};

const WALK_MS = 35_000;
const WALK_PAGES = 60;
const CHECKS = 30;
const READERS_AT_ONCE = 10;

type Found = {
  jobs: JobDraft[];
  seenTo?: string | null;
  problem?: string | null;
};

const himalayasKey = (): Record<string, string> => {
  const key = process.env.HIMALAYAS_API_KEY?.trim();
  return key ? { Authorization: `Bearer ${key}` } : {};
};
const jsearchKey = () => process.env.JSEARCH_API_KEY?.trim() ?? "";

function ask(url: string, headers: Record<string, string> = {}, wait = 20_000) {
  return fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(wait),
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; JobReader/1.0)",
      ...headers,
    },
  });
}

async function read(...request: Parameters<typeof ask>) {
  const response = await ask(...request);
  if (!response.ok) throw new Error(`Answered ${response.status}`);
  return response;
}

const reason = (error: unknown) =>
  error instanceof Error ? error.message : "No answer";

// Newest first, so it stops at the newest job of the last run.
async function himalayas(seenTo: string | null): Promise<Found> {
  const until = Date.now() + WALK_MS;
  const stop = seenTo ? Date.parse(seenTo) / 1000 : 0;
  const jobs: HimalayasJob[] = [];
  let newest = 0;
  let pages = 0;
  let cursor = "";
  let problem: string | null = null;
  try {
    do {
      const page = (await (
        await read(
          `${HIMALAYAS}?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
          himalayasKey(),
        )
      ).json()) as { jobs?: HimalayasJob[]; nextCursor?: string | null };
      const found = page.jobs ?? [];
      pages += 1;
      jobs.push(...found);
      newest = Math.max(newest, ...found.map((job) => job.pubDate));
      cursor = page.nextCursor ?? "";
      if (!found.length || found.every((job) => job.pubDate <= stop)) break;
    } while (cursor && pages < WALK_PAGES && Date.now() < until);
  } catch (error) {
    problem = reason(error);
  }
  return {
    jobs: readHimalayas(jobs),
    seenTo: newest && !problem ? new Date(newest * 1000).toISOString() : null,
    problem,
  };
}

async function together(asks: Promise<JobDraft[]>[]): Promise<Found> {
  const parts = await Promise.allSettled(asks);
  const failed = parts.find((part) => part.status === "rejected");
  return {
    jobs: parts.flatMap((part) =>
      part.status === "fulfilled" ? part.value : [],
    ),
    problem: failed ? reason(failed.reason) : null,
  };
}

const weWorkRemotely = () =>
  together(
    WWR_PARTS.map(async (part) =>
      readWeWorkRemotely(await (await read(`${WWR}${part}-jobs.rss`)).text()),
    ),
  );

async function jobspresso(): Promise<Found> {
  return { jobs: readJobspresso(await (await read(JOBSPRESSO)).text()) };
}

// Starts at a random company, so the same ones are not always last when time runs out.
async function hiringPages(): Promise<Found> {
  const until = Date.now() + WALK_MS;
  const from = Math.floor(Math.random() * YC_BOARDS.length);
  const waiting = [...YC_BOARDS.slice(from), ...YC_BOARDS.slice(0, from)];
  const jobs: JobDraft[] = [];
  let failed = 0;
  const reader = async () => {
    while (waiting.length && Date.now() < until) {
      const [system, board, company] = waiting.shift()!;
      try {
        const page = await read(HIRING_PAGE[system](board));
        jobs.push(...readHiringPage(system, company, await page.json()));
      } catch {
        failed += 1;
      }
    }
  };
  await Promise.all(Array.from({ length: READERS_AT_ONCE }, reader));
  const missed = failed + waiting.length;
  return {
    jobs,
    problem:
      missed > YC_BOARDS.length / 4
        ? `${missed} of ${YC_BOARDS.length} hiring pages were not read`
        : null,
  };
}

// Each page is 10 jobs and costs one search.
const google = (source: KeyedSource) => () => {
  const wanted = Math.trunc(Number(process.env.JSEARCH_PAGES)) || 1;
  const pages = Math.min(Math.max(wanted, 1), 20);
  return together(
    googleAsks(source, Math.floor(Date.now() / 86_400_000)).map(
      async ({ query, country }) => {
        const params = new URLSearchParams({
          query,
          country,
          num_pages: String(pages),
          date_posted: "month",
          work_from_home: "true",
        });
        const answer = (await (
          await read(
            `${JSEARCH}?${params}`,
            { "x-api-key": jsearchKey() },
            45_000,
          )
        ).json()) as { data?: { jobs?: GoogleJob[] } };
        return readGoogle(source, answer.data?.jobs ?? [], country);
      },
    ),
  );
};

const READERS: Record<JobSource, (seenTo: string | null) => Promise<Found>> = {
  himalayas,
  weworkremotely: weWorkRemotely,
  jobspresso,
  ycombinator: hiringPages,
  linkedin: google("linkedin"),
  indeed: google("indeed"),
  wellfound: google("wellfound"),
};

async function dropClosed() {
  const due = await adminRpc("app_sales_jobs_to_check", { take: CHECKS });
  if (!due.ok) return 0;
  const closed: string[] = [];
  const waiting = due.data as { id: string; sourceId: string }[];
  for (let at = 0; at < waiting.length; at += 5)
    await Promise.all(
      waiting.slice(at, at + 5).map(async ({ id, sourceId }) => {
        const path = new URL(sourceId).pathname;
        const answer = await ask(`${HIMALAYAS}${path}`, himalayasKey()).catch(
          () => null,
        );
        if (answer?.status === 410 || answer?.status === 404) closed.push(id);
      }),
    );
  if (closed.length)
    await adminRpc("app_sales_jobs_closed", { targets: closed });
  return closed.length;
}

export type PullResult = {
  ran: number;
  added: number;
  closed: number;
  problems: string[];
};

export async function pullJobs(byHand: boolean): Promise<PullResult> {
  const due = await adminRpc("app_sales_jobs_due", {
    by_hand: byHand,
    skip: jsearchKey() ? [] : KEYED_SOURCES,
  });
  if (!due.ok) throw new Error(due.message);
  const boards = due.data as { source: JobSource; seenTo: string | null }[];
  const problems: string[] = [];
  let added = 0;

  await Promise.all(
    boards.map(async ({ source, seenTo }) => {
      const found = await READERS[source](seenTo).catch((error): Found => ({
        jobs: [],
        problem: reason(error),
      }));
      const saved = await adminRpc("app_sales_jobs_save", {
        board: source,
        jobs: found.jobs,
        seen_to: found.seenTo ?? null,
        problem: found.problem ?? null,
      });
      if (saved.ok) added += saved.data as number;
      const problem = saved.ok ? found.problem : saved.message;
      if (problem) {
        problems.push(SOURCE_LABEL[source]);
        console.error("[sales] jobs", source, problem);
      }
    }),
  );

  const closed = byHand ? 0 : await dropClosed();
  return { ran: boards.length, added, closed, problems };
}
