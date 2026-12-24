import { Hammer, MessageCircle, Moon, type LucideIcon } from "lucide-react";

import { AheadLink } from "@/components/admin/ahead";
import { ProjectLogo } from "@/components/admin/work/project-logo";
import { Button } from "@/components/ui/button";
import type { BusyTask } from "@/data/work";
import { FOCUS_RING, PANEL, TONE_SOFT } from "@/lib/admin-ui";
import { timeAgo } from "@/lib/projects/format";
import { cn } from "@/lib/utils";
import {
  TASK_STATUS_LABEL,
  TASK_STATUS_TONE,
  taskCode,
} from "@/lib/work/tasks";

const ALL = "/tasks?dates=all";
const SHOWN = 6;

export function DashboardTasks({
  working,
  chatOnly,
  quiet,
}: {
  working: BusyTask[];
  chatOnly: BusyTask[];
  quiet: BusyTask[];
}) {
  return (
    <section
      aria-labelledby="open-tasks"
      className={cn(PANEL, "min-w-0 rounded-2xl p-5")}
    >
      <div className="flex items-center justify-between gap-3">
        <h2
          id="open-tasks"
          className="text-base font-semibold tracking-[-0.01em]"
        >
          Tasks
        </h2>
        <Button asChild variant="ghost" size="sm">
          <AheadLink href={ALL} aria-label="See all tasks">
            See all
          </AheadLink>
        </Button>
      </div>
      {working.length + chatOnly.length + quiet.length ? (
        <>
          <Group label="Being worked on" icon={Hammer} list={working} />
          <Group label="Only chat" icon={MessageCircle} list={chatOnly} chat />
          <Group label="No activity" icon={Moon} list={quiet} />
        </>
      ) : (
        <p className="text-muted-foreground py-1 text-sm">No open tasks.</p>
      )}
    </section>
  );
}

function Group({
  label,
  icon: Icon,
  list,
  chat = false,
}: {
  label: string;
  icon: LucideIcon;
  list: BusyTask[];
  chat?: boolean;
}) {
  if (!list.length) return null;
  const more = list.length - SHOWN;
  return (
    <div className="mt-4 first-of-type:mt-3">
      <h3 className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
        <Icon className="size-3.5" />
        {label}
        <span className="tabular-nums">{list.length}</span>
      </h3>
      <ul className="-mx-2 mt-1">
        {list.slice(0, SHOWN).map((item) => (
          <li key={item.task.id}>
            <Row {...item} chat={chat} />
          </li>
        ))}
      </ul>
      {more > 0 ? (
        <AheadLink
          href={ALL}
          className={cn(
            "text-muted-foreground hover:text-foreground inline-flex min-h-8 items-center rounded-md text-xs",
            FOCUS_RING,
          )}
        >
          {more} more
        </AheadLink>
      ) : null}
    </div>
  );
}

function Row({ task, news, chat }: BusyTask & { chat: boolean }) {
  const who = news?.mine ? "You" : news?.authorName;
  const place = [task.projectName, task.personName].filter(Boolean).join(", ");
  return (
    <AheadLink
      href={`/tasks/${task.number}`}
      className={cn(
        "flex items-center gap-3 rounded-lg px-2 py-2 transition-colors duration-150 hover:bg-black/[0.04]",
        FOCUS_RING,
      )}
    >
      <ProjectLogo
        name={task.projectName ?? task.title}
        logo={task.projectLogo}
        logoDark={task.projectLogoDark}
        size="sm"
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
            {taskCode(task.number)}
          </span>
          <span className="truncate text-sm font-medium">{task.title}</span>
        </span>
        <span className="text-muted-foreground flex gap-2 text-[13px]">
          <span className="truncate">
            {news
              ? `${who}${chat ? ":" : ""} ${news.text}`
              : place || "No one yet"}
          </span>
          {news ? (
            <span className="shrink-0 tabular-nums">
              {timeAgo(news.createdAt)}
            </span>
          ) : null}
        </span>
      </span>
      <span
        className={cn(
          "shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium",
          TONE_SOFT[TASK_STATUS_TONE[task.status]],
        )}
      >
        {TASK_STATUS_LABEL[task.status]}
      </span>
    </AheadLink>
  );
}
