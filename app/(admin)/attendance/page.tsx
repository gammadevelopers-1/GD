import { CalendarCheck } from "lucide-react";
import { MonthNav } from "@/components/admin/attendance/month-nav";
import {
  DAY_LABEL,
  DAY_TONE,
  PersonMonthView,
} from "@/components/admin/attendance/person-month";
import { EmptyState } from "@/components/admin/empty-state";
import { HoverLink } from "@/components/admin/link-wait";
import { PageHeading } from "@/components/admin/page-heading";
import { Face } from "@/components/admin/team/team-list";
import {
  getMarkedOn,
  getPersonMonth,
  getTotals,
  type PersonMonth,
} from "@/data/attendance";
import { requireViewer, type Viewer } from "@/data/auth";
import { getTeamDirectory } from "@/data/team";
import { FOCUS_RING, PANEL, TONE_SOFT } from "@/lib/admin-ui";
import {
  lastDay,
  readMonth,
  TEAM_ZONE,
  type MarkedDay,
} from "@/lib/attendance/days";
import { formatTime } from "@/lib/booking/schedule";
import { cn } from "@/lib/utils";
import { todayDay } from "@/lib/work/tasks";

export const metadata = { title: "Attendance" };

const PATH = "/attendance";

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const viewer = await requireViewer();
  const today = todayDay();
  const month = readMonth((await searchParams).month, today);
  const mine = await getPersonMonth(viewer.id, month);
  const owner = viewer.role === "owner";

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeading title="Attendance" />
      {mine ? <Mine {...{ mine, month, today }} /> : null}
      {owner ? <Team {...{ viewer, month, today }} /> : null}
      {!mine && !owner ? (
        <EmptyState
          icon={CalendarCheck}
          title="Nothing to mark"
          description="Your attendance is not kept."
        />
      ) : null}
    </div>
  );
}

function Mine({
  mine,
  month,
  today,
}: {
  mine: PersonMonth;
  month: string;
  today: string;
}) {
  return (
    <div className="mb-8">
      <PersonMonthView
        path={PATH}
        month={month}
        today={today}
        record={mine}
        canMark
      />
    </div>
  );
}

const COLUMNS =
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 md:grid-cols-[minmax(0,1fr)_10rem_5rem_5rem_5rem_6rem]";

async function Team({
  viewer,
  month,
  today,
}: {
  viewer: Viewer;
  month: string;
  today: string;
}) {
  const year = month.slice(0, 4);
  const [members, inMonth, inYear, marked] = await Promise.all([
    getTeamDirectory(viewer),
    getTotals(`${month}-01`, lastDay(month)),
    getTotals(`${year}-01-01`, `${year}-12-31`),
    getMarkedOn(today),
  ]);
  const people = members.filter(
    (member) => member.isActive && inMonth.has(member.id),
  );

  return (
    <>
      <div className="mb-3 -ml-2 flex">
        <MonthNav path={PATH} month={month} today={today} />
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
            <span>Today</span>
            <span>Present</span>
            <span>Off</span>
            <span>Absent</span>
            <span>Leaves left</span>
          </div>
          <ul className="divide-y divide-black/[0.06]">
            {people.map((person) => {
              const total = inMonth.get(person.id)!;
              const yearly = inYear.get(person.id)!;
              const left = yearly.leaves - yearly.off;
              return (
                <li key={person.id}>
                  <HoverLink
                    href={`/employees/${person.id}?month=${month}`}
                    mark={false}
                    className={cn(
                      COLUMNS,
                      "py-3 text-[13px] tabular-nums transition-colors duration-150 hover:bg-black/[0.025]",
                      FOCUS_RING,
                      "focus-visible:ring-inset",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <Face member={person} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">
                          {person.fullName}
                        </span>
                        <span className="text-muted-foreground block md:hidden">
                          {total.present} present, {total.off} off,{" "}
                          {total.absent} absent
                        </span>
                        <span className="text-muted-foreground block md:hidden">
                          {left} of {yearly.leaves} leaves left
                        </span>
                      </span>
                    </span>
                    <Today mark={marked.get(person.id)} />
                    <span className="hidden md:block">{total.present}</span>
                    <span className="hidden md:block">{total.off}</span>
                    <span className="hidden md:block">{total.absent}</span>
                    <span className="hidden md:block">
                      {left} of {yearly.leaves}
                    </span>
                  </HoverLink>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <EmptyState
          icon={CalendarCheck}
          title="Nobody to show"
          description="Turn on attendance for a person in Employees."
        />
      )}
    </>
  );
}

function Today({ mark }: { mark: MarkedDay | undefined }) {
  return (
    <span className="min-w-0">
      <span
        className={cn(
          "inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
          TONE_SOFT[mark ? DAY_TONE[mark.status] : "muted"],
        )}
      >
        {!mark
          ? "Not marked"
          : mark.status === "present" && mark.cameAt
            ? `In at ${formatTime(mark.cameAt, TEAM_ZONE)}`
            : DAY_LABEL[mark.status]}
      </span>
      {mark?.note ? (
        <span className="text-muted-foreground mt-0.5 hidden truncate text-xs md:block">
          {mark.note}
        </span>
      ) : null}
    </span>
  );
}
