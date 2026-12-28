"use client";

import { useState } from "react";
import { ListChecks } from "lucide-react";

import { EmptyState } from "@/components/admin/empty-state";
import { WeekView } from "@/components/portal/work/week-view";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PANEL, TONE_SOFT } from "@/lib/admin-ui";
import { CLIENT_TASK_ORDER, type ClientTask } from "@/lib/clients/work";
import { cn } from "@/lib/utils";
import {
  dayLabel,
  TASK_STATUS_LABEL,
  TASK_STATUS_TONE,
  type TaskStatus,
} from "@/lib/work/tasks";

export function ClientTasks({
  tasks,
  today,
}: {
  tasks: ClientTask[];
  today: string;
}) {
  const [view, setView] = useState<"all" | "weeks">("all");
  const [status, setStatus] = useState<TaskStatus | "all">("all");
  const shown = tasks
    .filter((task) => status === "all" || task.status === status)
    .sort(
      (a, b) =>
        CLIENT_TASK_ORDER.indexOf(a.status) -
          CLIENT_TASK_ORDER.indexOf(b.status) || b.date.localeCompare(a.date),
    );
  const count = (wanted: TaskStatus) =>
    tasks.filter((task) => task.status === wanted).length;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-foreground text-2xl leading-8 font-semibold tracking-[-0.035em]">
          Tasks
        </h1>
        <Tabs
          value={view}
          onValueChange={(next) => setView(next as typeof view)}
          className="max-sm:w-full"
        >
          <TabsList className="max-md:h-11! max-sm:w-full">
            <TabsTrigger value="all">All tasks</TabsTrigger>
            <TabsTrigger value="weeks">Week by week</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {view === "weeks" ? (
        <WeekView tasks={tasks} today={today} heading="h2" />
      ) : tasks.length ? (
        <>
          <div className="mb-3 overflow-x-auto">
            <Tabs
              value={status}
              onValueChange={(next) => setStatus(next as typeof status)}
            >
              <TabsList className="max-md:h-11!">
                <TabsTrigger value="all">
                  All <Count>{tasks.length}</Count>
                </TabsTrigger>
                {CLIENT_TASK_ORDER.filter(count).map((item) => (
                  <TabsTrigger key={item} value={item}>
                    {TASK_STATUS_LABEL[item]} <Count>{count(item)}</Count>
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
          <ul
            className={cn(
              PANEL,
              "divide-y divide-black/[0.06] overflow-hidden rounded-2xl bg-white",
            )}
          >
            {shown.map((task) => (
              <li
                key={task.id}
                className="flex items-center gap-4 px-4 py-3 text-sm sm:px-5"
              >
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <span className="font-medium">{task.title}</span>
                  <span className="text-muted-foreground block text-xs tabular-nums sm:hidden">
                    {dayLabel(task.date)}
                  </span>
                </span>
                <span className="text-muted-foreground shrink-0 text-[13px] tabular-nums max-sm:hidden">
                  {dayLabel(task.date)}
                </span>
                <span className="flex shrink-0 justify-end sm:w-24">
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
                      TONE_SOFT[TASK_STATUS_TONE[task.status]],
                    )}
                  >
                    {TASK_STATUS_LABEL[task.status]}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <EmptyState
          icon={ListChecks}
          title="No tasks yet"
          description="Everything the team works on for you shows up here."
        />
      )}
    </>
  );
}

const Count = ({ children }: { children: React.ReactNode }) => (
  <span className="text-muted-foreground font-normal tabular-nums">
    {children}
  </span>
);
