import { Suspense } from "react";
import { LayoutDashboard } from "lucide-react";
import { DashboardBodySkeleton } from "@/components/admin/dashboard-skeleton";
import { DashboardNotes } from "@/components/admin/dashboard-notes";
import { DashboardTasks } from "@/components/admin/dashboard-tasks";
import { EmptyState } from "@/components/admin/empty-state";
import { HoverLink } from "@/components/admin/link-wait";
import { PageHeading } from "@/components/admin/page-heading";
import { Button } from "@/components/ui/button";
import { requireViewer, type Viewer } from "@/data/auth";
import { getTaskUnread } from "@/data/notifications";
import { getNextMeetings, MEETING_DAYS } from "@/data/overview";
import { getPrivateNotes } from "@/data/private-notes";
import { getActiveTasks, getWorkPeople } from "@/data/work";
import { FOCUS_RING, PANEL } from "@/lib/admin-ui";
import { formatShortDay, formatTime } from "@/lib/booking/schedule";
import type { Call } from "@/lib/sales/types";
import { canSee } from "@/lib/team/tabs";
import { cn } from "@/lib/utils";

export const metadata = { title: "Dashboard" };

const ZONE = "Asia/Karachi";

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
  const seesTasks = canSee(viewer, "projects");
  const [next, notes, tasks, unread, people] = await Promise.all([
    getNextMeetings(viewer),
    getPrivateNotes(),
    seesTasks ? getActiveTasks() : null,
    seesTasks ? getTaskUnread() : {},
    seesTasks ? getWorkPeople() : [],
  ]);

  return (
    <div className="space-y-5">
      {next || tasks || canSee(viewer, "chat") ? null : (
        <EmptyState
          icon={LayoutDashboard}
          title="Nothing is open for you yet"
          description="Ask the Super Admin to turn on your tabs."
        />
      )}
      <div className={cn("grid gap-5", next && "lg:grid-cols-2")}>
        {next ? <Meetings {...next} /> : null}
        <DashboardNotes notes={notes} />
      </div>
      {tasks ? (
        <DashboardTasks tasks={tasks} unread={unread} people={people} />
      ) : null}
    </div>
  );
}

function Meetings({ meetings, now }: { meetings: Call[]; now: number }) {
  return (
    <section className={cn(PANEL, "min-w-0 rounded-2xl bg-white p-5")}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold tracking-[-0.01em]">
          Next meetings
        </h2>
        <Button asChild variant="ghost" size="sm">
          <HoverLink href="/sales/calendar" aria-label="See all meetings">
            See all
          </HoverLink>
        </Button>
      </div>
      {meetings.length ? (
        <ul className="-mx-2 grid sm:grid-cols-2">
          {meetings.map((call) => (
            <li key={call.id}>
              <HoverLink
                href={`/sales/meetings/${call.id}`}
                mark={false}
                className={cn(
                  "block rounded-lg px-2 py-2 transition-colors duration-150 hover:bg-black/[0.04]",
                  FOCUS_RING,
                )}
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
        <p className="text-muted-foreground py-1 text-sm">
          No meetings in the next {MEETING_DAYS} days.
        </p>
      )}
    </section>
  );
}
