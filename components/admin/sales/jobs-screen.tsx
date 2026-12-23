"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  ArrowUpRight,
  BriefcaseBusiness,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { useCanChange, WriteOnly } from "@/components/admin/can-change";
import { Choice } from "@/components/admin/sales/filter-bar";
import { LinkGroup, useGoal, WaitArea } from "@/components/admin/sales/nav";
import {
  Blank,
  ON_TINT,
  profileRow,
  profileTile,
  SalesHeading,
} from "@/components/admin/sales/parts";
import { JobRowsSkeleton } from "@/components/admin/sales/skeletons";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
} from "@/components/ui/pagination";
import { Spinner } from "@/components/ui/spinner";
import {
  agoLabel,
  filled,
  JOB_KINDS,
  JOB_REGIONS,
  JOB_SOURCES,
  JOBS_PATH,
  JOBS_PER_PAGE,
  jobsLink,
  KIND_LABEL,
  NO_JOB_FILTERS,
  otherBoards,
  readJobFilters,
  REGION_LABEL,
  SOURCE_COLOR,
  SOURCE_LABEL,
  type Job,
  type JobBoard,
  type JobFilters,
  type JobKind,
  type JobList,
  type JobSource,
} from "@/lib/sales/jobs";
import { cn } from "@/lib/utils";

const SEARCH_DELAY = 300;

const options = <T extends string>(
  list: readonly T[],
  label: Record<T, string>,
) => list.map((id) => ({ id, name: label[id] }));

function checkedAt(boards: JobBoard[]) {
  const times = boards.flatMap((board) => board.okAt ?? []).sort();
  return times.at(-1) ?? null;
}

export function JobsScreen({
  list,
  filters,
  page,
  now,
}: {
  list: JobList;
  filters: JobFilters;
  page: number;
  now: number;
}) {
  const { go } = useGoal(JOBS_PATH);
  const canChange = useCanChange();
  const { total, rows, boards } = list;
  const checked = checkedAt(boards);
  const pages = Math.max(1, Math.ceil(total / JOBS_PER_PAGE));
  const filtered = Object.keys(filled(filters)).length > 0;
  const down = boards.filter((board) => board.problem);
  const toPage = (to: number) => {
    window.scrollTo({ top: 0 });
    go(jobsLink(filters, to));
  };

  return (
    <div className="mx-auto max-w-6xl">
      <SalesHeading
        title="Jobs"
        below={
          checked
            ? `${total.toLocaleString("en-US")} remote ${total === 1 ? "job" : "jobs"}, checked ${agoLabel(checked, now)}`
            : null
        }
      >
        {checked && canChange ? <CheckButton /> : null}
      </SalesHeading>

      <JobFilterBar
        filters={filters}
        sources={JOB_SOURCES.filter(
          (source) =>
            source === filters.source ||
            boards.some((board) => board.source === source && board.okAt),
        )}
      />

      {down.length ? (
        <p className="text-muted-foreground mb-4 text-[13px]">
          {down.map((board) => SOURCE_LABEL[board.source]).join(" and ")} did
          not answer last time. Older jobs are still shown.
        </p>
      ) : null}

      <WaitArea path={JOBS_PATH} fallback={<JobRowsSkeleton />}>
        {rows.length ? (
          <>
            <ul className="@container space-y-2">
              {rows.map((job) => (
                <JobRow key={job.id} job={job} now={now} />
              ))}
            </ul>
            {pages > 1 ? (
              <div className="mt-5 flex items-center justify-between gap-3">
                <span className="text-muted-foreground text-[13px] tabular-nums">
                  Page {page} of {pages}
                </span>
                <Pagination className="mx-0 w-auto">
                  <PaginationContent className="gap-2">
                    {page > 1 ? (
                      <PaginationItem>
                        <Button
                          type="button"
                          variant="outline"
                          size="lg"
                          onClick={() => toPage(page - 1)}
                        >
                          <ChevronLeft data-icon="inline-start" />
                          Back
                        </Button>
                      </PaginationItem>
                    ) : null}
                    {page < pages ? (
                      <PaginationItem>
                        <Button
                          type="button"
                          variant="outline"
                          size="lg"
                          onClick={() => toPage(page + 1)}
                        >
                          Next
                          <ChevronRight data-icon="inline-end" />
                        </Button>
                      </PaginationItem>
                    ) : null}
                  </PaginationContent>
                </Pagination>
              </div>
            ) : null}
          </>
        ) : (
          <Blank
            icon={BriefcaseBusiness}
            title={filtered ? "No jobs match" : "No jobs yet"}
            text={
              filtered
                ? "Try fewer filters."
                : "The first check can take up to a minute."
            }
            action={
              filtered ? (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={() => go(JOBS_PATH, true)}
                >
                  Clear filters
                </Button>
              ) : (
                <WriteOnly>
                  <CheckButton first />
                </WriteOnly>
              )
            }
          />
        )}
      </WaitArea>
    </div>
  );
}

type Answer = {
  ok: boolean;
  error?: string;
  ran?: number;
  added?: number;
  problems?: string[];
};

function CheckButton({ first }: { first?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  const check = () =>
    start(async () => {
      const answer: Answer = await fetch("/api/sales/jobs", { method: "POST" })
        .then((response) => response.json())
        .catch(() => ({ ok: false }));
      if (!answer.ok) {
        toast.error(answer.error ?? "The server did not answer. Try again.");
        return;
      }
      if (!answer.ran) toast.success("Already up to date");
      else if (answer.problems?.length)
        toast.warning(`${answer.problems.join(" and ")} did not answer`);
      else
        toast.success(
          answer.added
            ? `${answer.added.toLocaleString("en-US")} new ${answer.added === 1 ? "job" : "jobs"}`
            : "No new jobs",
        );
      start(() => router.refresh());
    });

  return (
    <Button
      type="button"
      variant={first ? "admin-cta" : "outline"}
      size="lg"
      disabled={pending}
      onClick={check}
    >
      {pending ? (
        <Spinner data-icon="inline-start" />
      ) : (
        <RefreshCw data-icon="inline-start" />
      )}
      {pending ? "Checking" : first ? "Get jobs" : "Check now"}
    </Button>
  );
}

function JobFilterBar({
  filters: saved,
  sources,
}: {
  filters: JobFilters;
  sources: JobSource[];
}) {
  const { goal, go } = useGoal(JOBS_PATH);
  const filters = goal ? readJobFilters(Object.fromEntries(goal)) : saved;
  const [search, setSearch] = useState(saved.search);
  const [seen, setSeen] = useState(saved.search);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (saved.search !== seen) {
    setSeen(saved.search);
    if (saved.search !== search.trim() && !goal) setSearch(saved.search);
  }

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const apply = (change: Partial<JobFilters>) =>
    go(jobsLink({ ...filters, search: search.trim(), ...change }), true);

  return (
    <div className="mb-5 space-y-3">
      <section
        aria-label="Filters"
        aria-busy={goal !== null}
        className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center"
      >
        <div className="col-span-2 max-sm:overflow-x-auto max-sm:[&_a]:flex-1">
          <LinkGroup
            label="Region"
            items={[null, ...JOB_REGIONS].map((region) => ({
              href: jobsLink({ ...saved, region }),
              label: region ? REGION_LABEL[region] : "All",
              active: saved.region === region,
            }))}
          />
        </div>
        <InputGroup className="col-span-2 h-9 sm:w-44 md:h-8 xl:w-56">
          <InputGroupAddon>{goal ? <Spinner /> : <Search />}</InputGroupAddon>
          <InputGroupInput
            type="search"
            value={search}
            maxLength={80}
            onChange={(event) => {
              const text = event.target.value;
              setSearch(text);
              if (timer.current) clearTimeout(timer.current);
              timer.current = setTimeout(
                () => apply({ search: text.trim() }),
                SEARCH_DELAY,
              );
            }}
            placeholder="Title or company"
            aria-label="Search jobs"
          />
        </InputGroup>
        <Choice
          label="Type"
          value={filters.kind}
          onChange={(kind) => apply({ kind: kind as JobKind | null })}
          options={options(JOB_KINDS, KIND_LABEL)}
        />
        <Choice
          label="Site"
          value={filters.source}
          onChange={(source) => apply({ source: source as JobSource | null })}
          options={options(sources, SOURCE_LABEL)}
        />
        {Object.keys(filled(filters)).length ? (
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className="max-sm:justify-self-start"
            onClick={() => {
              if (timer.current) clearTimeout(timer.current);
              setSearch("");
              apply(NO_JOB_FILTERS);
            }}
          >
            <X className="size-3.5" />
            Clear
          </Button>
        ) : null}
      </section>

      <nav
        aria-label="Search on other sites"
        className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] leading-6"
      >
        <span className="text-muted-foreground">Search on</span>
        {otherBoards(filters).map(({ name, href }) => (
          <a
            key={name}
            href={href}
            target="_blank"
            rel="noopener"
            className="hover:text-gd-green-deep inline-flex items-center gap-1 font-medium transition-colors duration-150"
          >
            {name}
            <ArrowUpRight className="size-3.5" />
          </a>
        ))}
      </nav>
    </div>
  );
}

function JobRow({ job, now }: { job: Job; now: number }) {
  const color = SOURCE_COLOR[job.source];
  return (
    <li
      className={cn(
        "relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 rounded-2xl px-4 py-3.5 transition-colors duration-150 @4xl:grid-cols-[minmax(0,1fr)_10rem_8.5rem_6rem_6rem] @4xl:px-5",
        profileRow(color),
      )}
    >
      <div className="min-w-0 @max-4xl:col-start-1 @max-4xl:row-start-1">
        <a
          href={job.url}
          target="_blank"
          rel="noopener"
          title={job.title}
          className="visited:text-muted-foreground focus-visible:after:ring-gd-green block truncate text-[15px] leading-6 font-medium tracking-[-0.01em] outline-none! after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2"
        >
          {job.title}
        </a>
        <p className="text-muted-foreground flex min-w-0 items-center gap-x-3 text-[13px] leading-[18px]">
          <span className="truncate">{job.company || "No company name"}</span>
          <span className="flex shrink-0 items-center gap-1.5">
            <span
              aria-hidden
              className={cn("size-2 rounded-full", profileTile(color))}
            />
            {SOURCE_LABEL[job.source]}
          </span>
          {job.pay ? (
            <span className="shrink-0 tabular-nums @max-2xl:hidden">
              {job.pay}
            </span>
          ) : null}
        </p>
      </div>
      <div className="text-muted-foreground flex min-w-0 flex-wrap gap-x-3 text-[13px] leading-[18px] @max-4xl:col-span-2 @max-4xl:row-start-2 @4xl:contents">
        <span className="text-foreground truncate" title={job.place}>
          {job.place}
        </span>
        <span className="truncate">{KIND_LABEL[job.kind]}</span>
        <span className="whitespace-nowrap tabular-nums">
          {agoLabel(job.postedAt, now)}
        </span>
      </div>
      <Button
        asChild
        variant="outline"
        size="lg"
        className={cn(
          "relative z-10 @max-4xl:col-start-2 @max-4xl:row-start-1",
          ON_TINT,
        )}
      >
        <a
          href={job.url}
          target="_blank"
          rel="noopener"
          aria-label={`Apply for ${job.title} on ${SOURCE_LABEL[job.source]}`}
        >
          Apply
          <ArrowUpRight data-icon="inline-end" />
        </a>
      </Button>
    </li>
  );
}
