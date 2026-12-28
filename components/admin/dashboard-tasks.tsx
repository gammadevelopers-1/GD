"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { useAhead } from "@/components/admin/ahead";
import { UnreadCount } from "@/components/admin/nav-count";
import { rememberList } from "@/components/admin/work/came-from";
import { PersonName, PriorityMark } from "@/components/admin/work/pickers";
import { ProjectLogo } from "@/components/admin/work/project-logo";
import { PANEL, TONE_SOFT } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";
import {
  TASK_STATUS_LABEL,
  TASK_STATUS_TONE,
  dayLabel,
  taskCode,
  type WorkPerson,
  type WorkTask,
} from "@/lib/work/tasks";

const HEAD = "px-3 py-3 font-medium";

export function DashboardTasks({
  tasks,
  unread,
  people,
}: {
  tasks: WorkTask[];
  // New chat messages by task id.
  unread: Record<string, number>;
  people: WorkPerson[];
}) {
  useEffect(rememberList);
  const news = (task: WorkTask) => (unread[task.id] ? 1 : 0);
  const rows = [...tasks].sort((a, b) => news(b) - news(a));

  return (
    <section aria-labelledby="open-tasks" className="min-w-0">
      <h2
        id="open-tasks"
        className="mb-3 px-1 text-base font-semibold tracking-[-0.01em]"
      >
        Tasks
        <span className="text-muted-foreground ml-2 text-sm font-normal tabular-nums">
          {rows.length || null}
        </span>
      </h2>
      <div className={cn(PANEL, "overflow-hidden bg-white")}>
        {rows.length ? (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-black/[0.07] font-mono text-[9px] tracking-[0.16em] text-black/55 uppercase">
                <th className="w-16 py-3 pr-3 pl-4 font-medium">#</th>
                <th className={HEAD}>Title</th>
                <th className={cn(HEAD, "max-md:hidden")}>Project</th>
                <th className={cn(HEAD, "max-md:hidden")}>Person</th>
                <th className={cn(HEAD, "max-lg:hidden")}>Priority</th>
                <th className={cn(HEAD, "max-lg:hidden")}>Date</th>
                <th className="py-3 pr-4 pl-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((task) => (
                <Row
                  key={task.id}
                  task={task}
                  unread={unread[task.id] ?? 0}
                  person={people.find((item) => item.id === task.personId)}
                />
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-muted-foreground px-5 py-8 text-center text-sm">
            Nothing is in progress or in review.
          </p>
        )}
      </div>
    </section>
  );
}

function Row({
  task,
  unread,
  person,
}: {
  task: WorkTask;
  unread: number;
  person?: WorkPerson;
}) {
  const router = useRouter();
  const href = `/tasks/${task.number}`;
  const { prefetch, opening, ...hover } = useAhead(href);

  return (
    <tr
      {...hover}
      onClick={() => {
        opening();
        router.push(href);
      }}
      className="cursor-pointer border-b border-black/[0.05] transition-colors duration-150 last:border-0 hover:bg-black/[0.025]"
    >
      <td className="py-3 pr-3 pl-4 font-mono text-xs whitespace-nowrap text-black/55">
        {taskCode(task.number)}
      </td>
      <td className="px-3 py-3">
        <div className="flex items-center gap-2">
          <Link
            href={href}
            prefetch={prefetch}
            onClick={(event) => {
              event.stopPropagation();
              opening();
            }}
            className="text-foreground line-clamp-2 font-medium [overflow-wrap:anywhere] hover:underline"
          >
            {task.title}
          </Link>
          <UnreadCount count={unread} className="shrink-0" />
        </div>
        <span className="text-muted-foreground mt-0.5 block text-[13px] md:hidden">
          {[task.projectName, task.personName].filter(Boolean).join(", ")}
        </span>
      </td>
      <td className="px-3 py-3 whitespace-nowrap text-black/70 max-md:hidden">
        {task.projectName ? (
          <span className="flex items-center gap-1.5">
            <ProjectLogo
              name={task.projectName}
              logo={task.projectLogo}
              logoDark={task.projectLogoDark}
              size="sm"
            />
            {task.projectName}
          </span>
        ) : (
          <span className="text-black/55">No project</span>
        )}
      </td>
      <td className="px-3 py-3 whitespace-nowrap text-black/70 max-md:hidden">
        {task.personId && task.personName ? (
          <PersonName
            person={
              person ?? {
                id: task.personId,
                name: task.personName,
                profileId: null,
              }
            }
          />
        ) : (
          <span className="text-black/55">No one</span>
        )}
      </td>
      <td className="px-3 py-3 text-black/70 max-lg:hidden">
        <PriorityMark priority={task.priority} />
      </td>
      <td className="px-3 py-3 whitespace-nowrap text-black/70 max-lg:hidden">
        {dayLabel(task.date)}
      </td>
      <td className="py-3 pr-4 pl-3">
        <span
          className={cn(
            "inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
            TONE_SOFT[TASK_STATUS_TONE[task.status]],
          )}
        >
          {TASK_STATUS_LABEL[task.status]}
        </span>
      </td>
    </tr>
  );
}
