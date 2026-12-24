import { Suspense } from "react";
import { LayoutDashboard } from "lucide-react";
import { DashboardBodySkeleton } from "@/components/admin/dashboard-skeleton";
import { EmptyState } from "@/components/admin/empty-state";
import { HoverLink } from "@/components/admin/link-wait";
import { PageHeading } from "@/components/admin/page-heading";
import { Face } from "@/components/admin/work/face";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { requireViewer, type Viewer } from "@/data/auth";
import { getOverview } from "@/data/overview";
import { FOCUS_RING, PANEL, TONE_SOFT } from "@/lib/admin-ui";
import { formatShortDay, formatTime } from "@/lib/booking/schedule";
import type { Call } from "@/lib/sales/types";
import {
  TASK_STATUS_LABEL,
  TASK_STATUS_TONE,
  taskCode,
  todayDay,
  type WorkTask,
} from "@/lib/work/tasks";
import { cn } from "@/lib/utils";

export const metadata = { title: "Dashboard" };

const ZONE = "Asia/Karachi";
const FEW = 8;

function greeting() {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: ZONE,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date()),
  );
  if (hour < 5 || hour >= 17) return "Good evening";
  return hour < 12 ? "Good morning" : "Good afternoon";
}

export default async function DashboardPage() {
  const viewer = await requireViewer();
  const name = (viewer.displayName ?? viewer.fullName).split(" ")[0];

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeading title={`${greeting()}, ${name}`} />
      <Suspense fallback={<DashboardBodySkeleton />}>
        <DashboardBody viewer={viewer} />
      </Suspense>
    </div>
  );
}

async function DashboardBody({ viewer }: { viewer: Viewer }) {
  const { now, work, meetings, sales, team } = await getOverview(viewer);
  const owner = viewer.role === "owner";
  const tasks = work ? (owner ? work.everyone : work.mine) : null;
  const count = (status: WorkTask["status"]) =>
    tasks?.filter((task) => task.status === status).length ?? 0;
  const today = todayDay();
  const salesHref = owner ? "/sales?view=everyone" : "/sales";
  const meetingsToday = meetings?.filter(
    (call) => dayOf(call.startsAt) === today,
  ).length;

  const tiles = [
    tasks
      ? {
          label: owner ? "Open tasks" : "My open tasks",
          value: tasks.length,
          href: "/tasks",
        }
      : null,
    tasks ? { label: "In review", value: count("in_review") } : null,
    tasks && !sales
      ? { label: "In progress", value: count("in_progress") }
      : null,
    tasks && !sales ? { label: "Blocked", value: count("blocked") } : null,
    sales
      ? { label: "Follow ups due", value: sales.followUps, href: salesHref }
      : null,
    sales
      ? { label: "Messages to send", value: sales.messages, href: salesHref }
      : null,
    meetingsToday === undefined
      ? null
      : { label: "Meetings today", value: meetingsToday },
    team
      ? {
          label: "Team members",
          value: team.active,
          note: team.waiting ? `${team.waiting} invited` : undefined,
          href: "/team",
        }
      : null,
  ].filter((tile) => tile !== null);

  if (!tiles.length)
    return (
      <EmptyState
        icon={LayoutDashboard}
        title="Nothing is open for you yet"
        description="Ask the Super Admin to turn on your tabs."
      />
    );

  const side = Boolean(meetings || (owner && work?.projects.length));

  return (
    <>
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))]">
        {tiles.map((tile) => (
          <li key={tile.label}>
            <Tile {...tile} />
          </li>
        ))}
      </ul>

      <div
        className={cn(
          "mt-5 grid items-start gap-5",
          tasks && side && "lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]",
        )}
      >
        {tasks ? (
          <Box title={owner ? "Open tasks" : "My tasks"} href="/tasks">
            {tasks.length ? (
              <ul className="-mx-2">
                {tasks.slice(0, FEW).map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    showPerson={owner}
                    photo={
                      work?.people.find((item) => item.id === task.personId)
                        ?.photo
                    }
                  />
                ))}
              </ul>
            ) : (
              <Nothing>No open tasks.</Nothing>
            )}
          </Box>
        ) : null}

        {side ? (
          <div className="space-y-5">
            {meetings ? <Meetings meetings={meetings} now={now} /> : null}
            {owner && work?.projects.length ? (
              <Box title="Projects" href="/tasks/projects">
                <ul className="-mx-2">
                  {work.projects.slice(0, 6).map((project) => (
                    <li key={project.id}>
                      <HoverLink
                        href={`/tasks/projects/${project.id}`}
                        mark={false}
                        className={ROW}
                      >
                        <span className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="truncate font-medium">
                            {project.name}
                          </span>
                          <span className="text-muted-foreground shrink-0 text-[13px] tabular-nums">
                            {project.open} open
                          </span>
                        </span>
                        <Progress
                          aria-label={`${project.name} tasks done`}
                          value={
                            (project.done / (project.done + project.open)) * 100
                          }
                          className="mt-2 h-1"
                        />
                      </HoverLink>
                    </li>
                  ))}
                </ul>
              </Box>
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  );
}

const ROW = cn(
  "block rounded-lg px-2 py-2 transition-colors duration-150 hover:bg-black/[0.04]",
  FOCUS_RING,
);

const dayOf = (at: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(new Date(at));

function Tile({
  label,
  value,
  note,
  href,
}: {
  label: string;
  value: number;
  note?: string;
  href?: string;
}) {
  const inside = (
    <>
      <span className="text-muted-foreground block text-[13px]">{label}</span>
      <span className="mt-1.5 block text-2xl leading-8 font-semibold tracking-[-0.03em] tabular-nums">
        {value.toLocaleString("en-US")}
      </span>
      {note ? (
        <span className="text-muted-foreground block text-xs">{note}</span>
      ) : null}
    </>
  );
  const look = cn(PANEL, "block h-full rounded-2xl p-4");
  return href ? (
    <HoverLink
      href={href}
      mark={false}
      className={cn(look, "hover:border-gd-green/40", FOCUS_RING)}
    >
      {inside}
    </HoverLink>
  ) : (
    <div className={look}>{inside}</div>
  );
}

function Box({
  title,
  href,
  children,
}: {
  title: string;
  href: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn(PANEL, "rounded-2xl p-5")}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold tracking-[-0.01em]">{title}</h2>
        <Button asChild variant="ghost" size="sm">
          <HoverLink href={href} aria-label={`See all, ${title}`}>
            See all
          </HoverLink>
        </Button>
      </div>
      {children}
    </section>
  );
}

function Nothing({ children }: { children: React.ReactNode }) {
  return <p className="text-muted-foreground py-1 text-sm">{children}</p>;
}

function TaskRow({
  task,
  showPerson,
  photo,
}: {
  task: WorkTask;
  showPerson: boolean;
  photo?: string | null;
}) {
  return (
    <li>
      <HoverLink
        href={`/tasks/${task.number}`}
        mark={false}
        className={cn(ROW, "flex items-center gap-3")}
      >
        <span className="text-muted-foreground w-11 shrink-0 text-xs tabular-nums">
          {taskCode(task.number)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">
            {task.title}
          </span>
          <span className="text-muted-foreground block truncate text-[13px]">
            {task.projectName ?? "No project"}
          </span>
        </span>
        {showPerson && task.personName ? (
          <span className="text-muted-foreground flex max-w-36 shrink-0 items-center gap-1.5 text-[13px]">
            <Face name={task.personName} photo={photo} />
            <span className="truncate max-sm:sr-only">{task.personName}</span>
          </span>
        ) : null}
        <span
          className={cn(
            "shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
            TONE_SOFT[TASK_STATUS_TONE[task.status]],
          )}
        >
          {TASK_STATUS_LABEL[task.status]}
        </span>
      </HoverLink>
    </li>
  );
}

function Meetings({ meetings, now }: { meetings: Call[]; now: number }) {
  return (
    <Box title="Next meetings" href="/sales/calendar">
      {meetings.length ? (
        <ul className="-mx-2">
          {meetings.slice(0, 5).map((call) => (
            <li key={call.id}>
              <HoverLink
                href={`/sales/meetings/${call.id}`}
                mark={false}
                className={ROW}
              >
                <span className="block truncate text-sm font-medium">
                  {call.name || "No name"}
                </span>
                <span className="text-muted-foreground block truncate text-[13px] tabular-nums">
                  {new Date(call.startsAt).getTime() <= now
                    ? "Now"
                    : `${formatShortDay(call.startsAt, ZONE)}, ${formatTime(call.startsAt, ZONE)}`}
                  {call.company ? `, ${call.company}` : ""}
                </span>
              </HoverLink>
            </li>
          ))}
        </ul>
      ) : (
        <Nothing>None in the next 7 days.</Nothing>
      )}
    </Box>
  );
}
