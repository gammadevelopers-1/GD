import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ListChecks } from "lucide-react";

import { MonthNav } from "@/components/admin/attendance/month-nav";
import { BackLink } from "@/components/admin/back-link";
import { EmptyState } from "@/components/admin/empty-state";
import { HoverLink } from "@/components/admin/link-wait";
import { HowItWorks, Score } from "@/components/admin/performance/parts";
import { Face } from "@/components/admin/work/face";
import { ProjectLogo } from "@/components/admin/work/project-logo";
import { requireRole } from "@/data/auth";
import { getPerformance, type PerformanceTask } from "@/data/performance";
import { getWorkPeople } from "@/data/work";
import { FOCUS_RING, PANEL, TONE_SOFT } from "@/lib/admin-ui";
import { readMonth } from "@/lib/attendance/days";
import { isUuid } from "@/lib/projects/validation";
import { cn } from "@/lib/utils";
import { hoursLabel, reviewsLabel } from "@/lib/work/report";
import {
  dayLabel,
  TASK_STATUS_LABEL,
  TASK_STATUS_TONE,
  taskCode,
  todayDay,
} from "@/lib/work/tasks";

export const metadata: Metadata = { title: "Performance" };

const COLUMNS =
  "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 px-4 lg:grid-cols-[minmax(0,1fr)_6.5rem_7rem_10rem_5rem_7rem_4rem]";

export default async function PersonPerformancePage({
  params,
  searchParams,
}: {
  params: Promise<{ personId: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const viewer = await requireRole(["owner"]);
  const { personId } = await params;
  if (!isUuid(personId)) notFound();
  const today = todayDay();
  const month = readMonth((await searchParams).month, today);
  const [people, [found]] = await Promise.all([
    getWorkPeople(),
    getPerformance(viewer, month, personId),
  ]);
  const person = found?.person ?? people.find((item) => item.id === personId);
  if (!person) notFound();
  const total = found?.total;

  return (
    <div className="mx-auto max-w-6xl">
      <BackLink href={`/performance?month=${month}`} className="mb-5">
        Performance
      </BackLink>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Face big name={person.name} photo={person.photo} className="size-10" />
        <h1 className="font-display min-w-0 flex-1 truncate text-2xl leading-8 font-semibold tracking-[-0.035em]">
          {person.name}
        </h1>
        <HowItWorks />
      </div>
      <div className="mb-3 -ml-2 flex">
        <MonthNav
          path={`/performance/${personId}`}
          month={month}
          today={today}
        />
      </div>
      {found && total ? (
        <>
          <dl
            className={cn(
              PANEL,
              "mb-4 grid grid-cols-2 gap-x-6 gap-y-3 rounded-2xl px-4 py-3 text-[13px] sm:grid-cols-3 lg:grid-cols-6",
            )}
          >
            <Fact label="Score">
              <Score value={total.score} />
            </Fact>
            <Fact label="Done">
              {total.done} of {total.tasks}
            </Fact>
            <Fact label="Time to start">
              {total.waited === null ? "-" : hoursLabel(total.waited)}
            </Fact>
            <Fact label="First review">
              {total.firstReview === null ? "-" : hoursLabel(total.firstReview)}
            </Fact>
            <Fact label="Reviews per task">
              {total.reviews === null ? "-" : reviewsLabel(total.reviews)}
            </Fact>
            <Fact label="Hours taken">
              {total.counted
                ? `${hoursLabel(total.took)} of ${hoursLabel(total.given)}`
                : "-"}
            </Fact>
          </dl>
          <div className={cn(PANEL, "overflow-hidden bg-white")}>
            <div
              className={cn(
                COLUMNS,
                "text-muted-foreground hidden border-b border-black/[0.07] py-2.5 text-xs lg:grid",
              )}
            >
              <span>Task</span>
              <span>Status</span>
              <span>Time to start</span>
              <span>Work before review</span>
              <span>Given</span>
              <span>Took</span>
              <span className="text-center">Score</span>
            </div>
            <ul className="divide-y divide-black/[0.06]">
              {found.tasks.map((task) => (
                <li key={task.id}>
                  <TaskRow task={task} />
                </li>
              ))}
            </ul>
          </div>
        </>
      ) : (
        <EmptyState
          icon={ListChecks}
          title="No tasks in this month"
          description="Tasks given to this person show up here."
        />
      )}
    </div>
  );
}

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-muted-foreground mb-0.5 text-xs">{label}</dt>
      <dd className="font-medium tabular-nums">{children}</dd>
    </div>
  );
}

function TaskRow({ task }: { task: PerformanceTask }) {
  const { given, took, waited, reviews } = task;
  const over = given && took !== null ? took - given : null;
  const reviewLines = reviews.map((hours, index) => ({
    label: `Review ${index + 1}`,
    time: hours === null ? "-" : hoursLabel(hours),
  }));
  const tookText = took === null ? "-" : hoursLabel(took);

  return (
    <HoverLink
      href={`/tasks/${task.number}`}
      mark={false}
      className={cn(
        COLUMNS,
        "py-3 text-[13px] tabular-nums transition-colors duration-150 hover:bg-black/[0.025]",
        FOCUS_RING,
        "focus-visible:ring-inset",
      )}
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium [overflow-wrap:anywhere]">
          {task.title}
        </span>
        <span className="text-muted-foreground mt-0.5 flex min-w-0 items-center gap-1.5">
          {task.project ? (
            <>
              <ProjectLogo {...task.project} size="xs" />
              <span className="truncate">{task.project.name},</span>
            </>
          ) : null}
          <span className="shrink-0">
            {taskCode(task.number)}, {dayLabel(task.date)}
          </span>
        </span>
        <span className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 lg:hidden">
          <Small label="Status">{TASK_STATUS_LABEL[task.status]}</Small>
          <Small label="Time to start">
            {waited === null ? "-" : hoursLabel(waited)}
          </Small>
          {reviewLines.map((line) => (
            <Small key={line.label} label={line.label}>
              {line.time}
            </Small>
          ))}
          <Small label="Took">
            {tookText}
            {given ? ` of ${hoursLabel(given)}` : ""}
          </Small>
        </span>
      </span>
      <span className="hidden lg:block">
        <span
          className={cn(
            "inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
            TONE_SOFT[TASK_STATUS_TONE[task.status]],
          )}
        >
          {TASK_STATUS_LABEL[task.status]}
        </span>
      </span>
      <Cell>{waited === null ? "-" : hoursLabel(waited)}</Cell>
      <Cell>
        {reviewLines.length
          ? reviewLines.map((line) => (
              <span key={line.label} className="flex gap-2">
                <span className="text-muted-foreground">{line.label}</span>
                {line.time}
              </span>
            ))
          : "-"}
      </Cell>
      <Cell>{given ? hoursLabel(given) : "Not set"}</Cell>
      <Cell>
        {tookText}
        {over && Math.abs(over) >= 1 / 60 ? (
          <span
            className={cn(
              "block text-xs",
              over > 0 ? "text-destructive" : "text-gd-green-ink",
            )}
          >
            {hoursLabel(Math.abs(over))} {over > 0 ? "over" : "under"}
          </span>
        ) : null}
        {task.working ? (
          <span className="text-muted-foreground block text-xs">so far</span>
        ) : null}
      </Cell>
      <span className="flex justify-center">
        <Score value={task.score} />
      </span>
    </HoverLink>
  );
}

function Cell({ children }: { children: React.ReactNode }) {
  return <span className="hidden lg:block">{children}</span>;
}

function Small({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <span className="text-muted-foreground">{label}</span>
      <span>{children}</span>
    </>
  );
}
