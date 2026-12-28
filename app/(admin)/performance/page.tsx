import type { Metadata } from "next";
import { ChartNoAxesColumn, ChevronRight } from "lucide-react";

import { EmptyState } from "@/components/admin/empty-state";
import { HoverLink } from "@/components/admin/link-wait";
import { PageHeading } from "@/components/admin/page-heading";
import { HowItWorks, Score } from "@/components/admin/performance/parts";
import { PersonReport } from "@/components/admin/performance/person-report";
import { SeenReport } from "@/components/admin/performance/seen";
import { WeekNav } from "@/components/admin/performance/week-nav";
import { Face } from "@/components/admin/work/face";
import { requireTab } from "@/data/auth";
import {
  getNewReport,
  getPerformance,
  getReportTime,
  type PersonPerformance,
} from "@/data/performance";
import { FOCUS_RING, PANEL } from "@/lib/admin-ui";
import { canSee, seesTeam } from "@/lib/team/tabs";
import { cn } from "@/lib/utils";
import { hoursLabel, reviewsLabel } from "@/lib/work/report";
import {
  readReportWeek,
  reportHref,
  reportWeeks,
} from "@/lib/work/report-week";
import { todayDay } from "@/lib/work/tasks";

export const metadata: Metadata = { title: "Performance" };

const COLUMNS =
  "grid grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-4 px-4 md:grid-cols-[minmax(0,1.4fr)_5rem_7rem_7rem_6rem_6rem_4rem_1rem]";

export default async function PerformancePage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string }>;
}) {
  const viewer = await requireTab("performance");
  const [query, time, fresh] = await Promise.all([
    searchParams,
    getReportTime(),
    getNewReport(),
  ]);
  const today = todayDay();
  const week = readReportWeek(query.week, today) ?? reportWeeks(time).last;
  const people = await getPerformance(week);

  return (
    <div className="mx-auto max-w-6xl">
      {fresh?.week === week ? <SeenReport week={week} /> : null}
      <PageHeading
        title="Performance"
        action={
          <div className="flex flex-wrap gap-2 max-sm:*:flex-1">
            <WeekNav week={week} today={today} />
            <HowItWorks />
          </div>
        }
      />
      {seesTeam(viewer, "performance") ? (
        <TeamReport people={people} week={week} />
      ) : (
        <PersonReport
          own
          report={people[0]}
          opensTasks={canSee(viewer, "projects")}
        />
      )}
    </div>
  );
}

function TeamReport({
  people,
  week,
}: {
  people: PersonPerformance[];
  week: string;
}) {
  if (!people.length)
    return (
      <EmptyState
        icon={ChartNoAxesColumn}
        title="No tasks in this week"
        description="Tasks given to a person show up here."
      />
    );
  return (
    <div className={cn(PANEL, "overflow-hidden bg-white")}>
      <div
        className={cn(
          COLUMNS,
          "text-muted-foreground hidden border-b border-black/[0.07] py-2.5 text-xs md:grid",
        )}
      >
        <span>Name</span>
        <span>Tasks</span>
        <span>Time to start</span>
        <span>First review</span>
        <span>Reviews</span>
        <span>Hours</span>
        <span className="text-center">Score</span>
      </div>
      <ul className="divide-y divide-black/[0.06]">
        {people.map(({ person, total }) => (
          <li key={person.id}>
            <HoverLink
              href={reportHref(week, person.id)}
              mark={false}
              className={cn(
                COLUMNS,
                "py-3 text-[13px] tabular-nums transition-colors duration-150 hover:bg-black/[0.025]",
                FOCUS_RING,
                "focus-visible:ring-inset",
              )}
            >
              <span className="flex min-w-0 items-center gap-3">
                <Face big name={person.name} photo={person.photo} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {person.name}
                  </span>
                  <span className="text-muted-foreground block truncate md:hidden">
                    {total.done} of {total.tasks} done
                    {total.reviews === null
                      ? ""
                      : `, ${reviewsLabel(total.reviews)} reviews per task`}
                  </span>
                </span>
              </span>
              <Cell>
                {total.done} of {total.tasks}
              </Cell>
              <Cell>
                {total.waited === null ? "-" : hoursLabel(total.waited)}
              </Cell>
              <Cell>
                {total.firstReview === null
                  ? "-"
                  : hoursLabel(total.firstReview)}
              </Cell>
              <Cell>
                {total.reviews === null
                  ? "-"
                  : `${reviewsLabel(total.reviews)} per task`}
              </Cell>
              <Cell>
                {total.counted
                  ? `${hoursLabel(total.took)} of ${hoursLabel(total.given)}`
                  : "-"}
              </Cell>
              <span className="flex justify-center">
                <Score value={total.score} />
              </span>
              <ChevronRight className="text-muted-foreground size-4" />
            </HoverLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Cell({ children }: { children: React.ReactNode }) {
  return <span className="hidden md:block">{children}</span>;
}
