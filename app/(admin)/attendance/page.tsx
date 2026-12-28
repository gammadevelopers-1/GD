import { CalendarCheck } from "lucide-react";
import { DayNav } from "@/components/admin/attendance/day-nav";
import { MarkToday } from "@/components/admin/attendance/mark-today";
import { PersonMonthView } from "@/components/admin/attendance/person-month";
import { TeamDay, type DayRow } from "@/components/admin/attendance/team-day";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeading } from "@/components/admin/page-heading";
import { getMarkedOn, getPersonMonth, getTotals } from "@/data/attendance";
import { requireViewer, type Viewer } from "@/data/auth";
import { getTeamDirectory } from "@/data/team";
import {
  isoWeekday,
  minutesLate,
  readDay,
  readMonth,
} from "@/lib/attendance/days";
import { canSee } from "@/lib/team/tabs";
import { todayDay } from "@/lib/work/tasks";

export const metadata = { title: "Attendance" };

const PATH = "/attendance";

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; day?: string }>;
}) {
  const viewer = await requireViewer();
  const query = await searchParams;
  const today = todayDay();
  const month = readMonth(query.month, today);
  const [mine, now] = await Promise.all([
    getPersonMonth(viewer.id, month),
    getMarkedOn(today),
  ]);
  const team = canSee(viewer, "employees");
  const day = readDay(query.day, today);
  const days = <DayNav path={PATH} day={day} today={today} />;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeading
        title="Attendance"
        action={
          mine ? (
            <MarkToday
              today={today}
              marked={now.get(viewer.id)}
              workDay={mine.workDays.includes(isoWeekday(today))}
            />
          ) : team ? (
            days
          ) : null
        }
      />
      {mine ? (
        <PersonMonthView
          month={month}
          today={today}
          record={mine}
          step={{ path: PATH }}
        />
      ) : null}
      {mine && team ? (
        <div className="mt-8 mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold tracking-[-0.025em]">
            Team
          </h2>
          {days}
        </div>
      ) : null}
      {team ? <Team {...{ viewer, today, day }} /> : null}
      {!mine && !team ? (
        <EmptyState
          icon={CalendarCheck}
          title="Nothing to mark"
          description="Your attendance is not kept."
        />
      ) : null}
    </div>
  );
}

async function Team({
  viewer,
  day,
  today,
}: {
  viewer: Viewer;
  day: string;
  today: string;
}) {
  const [members, totals, marked] = await Promise.all([
    getTeamDirectory(viewer),
    getTotals(day, day),
    getMarkedOn(day),
  ]);
  const now = new Date().toISOString();

  const rows = members.flatMap((person): DayRow[] => {
    const total = totals.get(person.id);
    const mark = marked.get(person.id) ?? null;
    // Nobody from before they joined, or after they left.
    const here =
      person.isActive && (!total?.since || day >= total.since || day === today);
    if (!mark && (!total || !here)) return [];
    const availableFrom = mark?.expected ?? total?.availableFrom ?? null;
    const workDay = total ? total.workDays.includes(isoWeekday(day)) : true;
    return [
      {
        id: person.id,
        fullName: person.fullName,
        photo: person.photo,
        isActive: person.isActive,
        jobTitle: person.jobTitle,
        availableFrom,
        mark,
        state: mark
          ? mark.status === "off"
            ? "off"
            : mark.lateBy
              ? "late"
              : "present"
          : !workDay
            ? "rest"
            : day < today
              ? "absent"
              : "waiting",
        overdue: day === today ? minutesLate(now, availableFrom) : 0,
      },
    ];
  });

  return rows.length ? (
    <TeamDay rows={rows} day={day} today={today} />
  ) : (
    <EmptyState
      icon={CalendarCheck}
      title="Nobody to show"
      description={
        day === today
          ? "Turn on attendance for a person in Employees."
          : "Nobody marked on this day."
      }
    />
  );
}
