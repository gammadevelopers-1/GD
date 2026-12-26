"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, OctagonAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { PANEL, TONE_FILL } from "@/lib/admin-ui";
import { clientWeek, clientWeeks, type ClientTask } from "@/lib/clients/work";
import { cn } from "@/lib/utils";
import {
  dayLabel,
  TASK_STATUS_LABEL,
  TASK_STATUS_TONE,
  weekKey,
  weekRange,
} from "@/lib/work/tasks";

const DAY = 86_400_000;

function moveWeek(week: string, by: number) {
  const range = weekRange(week);
  if (!range) return week;
  const day = new Date(Date.parse(range.from) + by * 7 * DAY);
  return weekKey(day.toISOString().slice(0, 10));
}

function weekTitle(week: string, now: string) {
  if (week === now) return "This week";
  if (week === moveWeek(now, 1)) return "Next week";
  if (week === moveWeek(now, -1)) return "Last week";
  return `Week ${Number(week.slice(6))}`;
}

// The project week by week, with only what a client may see.
export function WeekView({
  tasks,
  today,
}: {
  tasks: ClientTask[];
  today: string;
}) {
  const now = weekKey(today);
  const [week, setWeek] = useState(now);
  const { first, last } = clientWeeks(tasks, today);
  const { total, done, blocked, groups } = clientWeek(tasks, week, today);
  const range = weekRange(week);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl leading-8 font-semibold tracking-[-0.035em]">
            {weekTitle(week, now)}
          </h1>
          {range ? (
            <p className="text-muted-foreground text-[13px] tabular-nums">
              {dayLabel(range.from)} to {dayLabel(range.to)}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {week === now ? null : (
            <Button
              type="button"
              variant="ghost"
              className="h-10 md:h-8"
              onClick={() => setWeek(now)}
            >
              This week
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Week before"
            className="size-10 md:size-8"
            disabled={week <= first}
            onClick={() => setWeek(moveWeek(week, -1))}
          >
            <ChevronLeft />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Week after"
            className="size-10 md:size-8"
            disabled={week >= last}
            onClick={() => setWeek(moveWeek(week, 1))}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>

      {total ? (
        <>
          <div>
            <p className="mb-2 flex justify-between gap-3 text-[13px] tabular-nums">
              <span className="font-medium">
                {done} of {total} done
              </span>
              <span className="text-muted-foreground">
                {blocked.length
                  ? `${blocked.length} blocked`
                  : "Nothing is blocked"}
              </span>
            </p>
            <Progress
              value={(done / total) * 100}
              aria-label={`${done} of ${total} tasks done`}
              className="h-1.5"
              indicatorClassName="bg-brand"
            />
          </div>

          {blocked.length ? (
            <section className="border-destructive/25 bg-destructive/[0.06] rounded-2xl border p-4">
              <h2 className="text-destructive mb-1 flex items-center gap-2 text-sm font-semibold">
                <OctagonAlert className="size-4" />
                Blocked
              </h2>
              <TaskRows tasks={blocked} />
            </section>
          ) : null}

          {groups.map(({ status, tasks: rows }) => (
            <section
              key={status}
              className={cn(PANEL, "rounded-2xl bg-white p-4")}
            >
              <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold">
                <span
                  className={cn(
                    "size-2 rounded-full",
                    TONE_FILL[TASK_STATUS_TONE[status]],
                  )}
                />
                {TASK_STATUS_LABEL[status]}
                <span className="text-muted-foreground font-normal tabular-nums">
                  {rows.length}
                </span>
              </h2>
              <TaskRows tasks={rows} />
            </section>
          ))}
        </>
      ) : (
        <p className="text-muted-foreground py-10 text-center text-sm">
          Nothing is planned for this week yet
        </p>
      )}
    </div>
  );
}

function TaskRows({ tasks }: { tasks: ClientTask[] }) {
  return (
    <ul className="divide-y divide-black/[0.06]">
      {tasks.map((task) => (
        <li
          key={task.id}
          className="flex items-baseline justify-between gap-4 py-2 text-sm last:pb-0"
        >
          <span className="min-w-0 [overflow-wrap:anywhere]">{task.title}</span>
          <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
            {dayLabel(task.date)}
          </span>
        </li>
      ))}
    </ul>
  );
}
