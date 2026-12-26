import type { Metadata } from "next";
import { ChartNoAxesColumn, ChevronRight } from "lucide-react";

import { MonthNav } from "@/components/admin/attendance/month-nav";
import { EmptyState } from "@/components/admin/empty-state";
import { HoverLink } from "@/components/admin/link-wait";
import { PageHeading } from "@/components/admin/page-heading";
import { HowItWorks, Score } from "@/components/admin/performance/parts";
import { Face } from "@/components/admin/work/face";
import { requireRole } from "@/data/auth";
import { getPerformance } from "@/data/performance";
import { FOCUS_RING, PANEL } from "@/lib/admin-ui";
import { readMonth } from "@/lib/attendance/days";
import { cn } from "@/lib/utils";
import { hoursLabel, reviewsLabel } from "@/lib/work/report";
import { todayDay } from "@/lib/work/tasks";

export const metadata: Metadata = { title: "Performance" };

const COLUMNS =
  "grid grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-4 px-4 md:grid-cols-[minmax(0,1.4fr)_5rem_7rem_7rem_6rem_6rem_4rem_1rem]";

export default async function PerformancePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const viewer = await requireRole(["owner"]);
  const today = todayDay();
  const month = readMonth((await searchParams).month, today);
  const people = await getPerformance(viewer, month);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeading title="Performance" action={<HowItWorks />} />
      <div className="mb-3 -ml-2 flex">
        <MonthNav path="/performance" month={month} today={today} />
      </div>
      {people.length ? (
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
                  href={`/performance/${person.id}?month=${month}`}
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
      ) : (
        <EmptyState
          icon={ChartNoAxesColumn}
          title="No tasks in this month"
          description="Tasks given to a person show up here."
        />
      )}
    </div>
  );
}

function Cell({ children }: { children: React.ReactNode }) {
  return <span className="hidden md:block">{children}</span>;
}
