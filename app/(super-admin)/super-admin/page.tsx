import Link from "next/link";
import {
  ArrowRight,
  CalendarCheck2,
  CalendarDays,
  CalendarX2,
  TriangleAlert,
} from "lucide-react";

import { EmptyState } from "@/components/admin/empty-state";
import { KpiCard } from "@/components/admin/kpi-card";
import { PageHeading } from "@/components/admin/page-heading";
import { UpcomingList } from "@/components/super-admin/upcoming-list";
import { CalendarMissing } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import { getBookingCalendar, listMeetings } from "@/data/booking";
import { requireSuperAdmin } from "@/data/super-admin";
import { dayKey } from "@/lib/booking/schedule";
import { phaseOf } from "@/lib/booking/types";
import { notificationsConfigured } from "@/lib/notifications/send";

const MONTH = 30 * 24 * 60 * 60_000;
const REMINDER_LATE = 20 * 60_000;

export default async function SuperAdminPage() {
  await requireSuperAdmin();
  const [calendar, list] = await Promise.all([
    getBookingCalendar(),
    listMeetings(),
  ]);

  if (!calendar.ok || !list.ok) {
    return (
      <>
        <PageHeading title="Overview" />
        <CalendarMissing />
      </>
    );
  }

  const now = new Date().getTime();
  const { settings } = calendar.data;
  const meetings = list.data;
  const ahead = meetings
    .filter((meeting) => ["upcoming", "live"].includes(phaseOf(meeting, now)))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const today = dayKey(now, settings.timezone);
  const recent = meetings.filter(
    (meeting) =>
      new Date(meeting.startsAt).getTime() > now - MONTH &&
      ["past", "cancelled"].includes(phaseOf(meeting, now)),
  );
  const ranAt = settings.remindersRanAt
    ? new Date(settings.remindersRanAt).getTime()
    : 0;

  const todo = [
    settings.isAccepting
      ? null
      : {
          text: "New bookings are switched off",
          href: "/super-admin/calendar",
        },
    settings.meetingUrl
      ? null
      : {
          text: "No meeting link yet, so guests get an email without one",
          href: "/super-admin/calendar?tab=meeting",
        },
    notificationsConfigured()
      ? null
      : {
          text: "Emails are not set up: add RESEND_API_KEY and NOTIFICATIONS_FROM",
          href: null,
        },
    now - ranAt > REMINDER_LATE
      ? {
          text: ranAt
            ? "The reminder job has stopped running"
            : "The reminder job has not run yet: set up supabase/booking-reminder-cron.sql",
          href: null,
        }
      : null,
  ].filter((item) => item !== null);

  return (
    <>
      <PageHeading title="Overview" />

      {todo.length ? (
        <ul className="mb-5 divide-y divide-amber-700/15 rounded-[20px] border border-amber-700/25 bg-amber-500/[0.08] px-5">
          {todo.map((item) => (
            <li
              key={item.text}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-[13px] font-medium text-amber-900"
            >
              <TriangleAlert className="size-4 shrink-0" />
              <span className="min-w-0 flex-1">{item.text}</span>
              {item.href ? (
                <Link
                  href={item.href}
                  className="inline-flex items-center gap-1 font-semibold underline-offset-4 hover:underline"
                >
                  Fix
                  <ArrowRight className="size-3.5" />
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiCard
          label="Today"
          value={String(
            ahead.filter(
              (meeting) =>
                dayKey(meeting.startsAt, settings.timezone) === today,
            ).length,
          )}
          icon={CalendarDays}
        />
        <KpiCard
          label="Upcoming"
          value={String(ahead.length)}
          href="/super-admin/meetings"
        />
        <KpiCard
          label="Happened"
          note="Last 30 days"
          value={String(
            recent.filter((meeting) => meeting.status === "booked").length,
          )}
          icon={CalendarCheck2}
        />
        <KpiCard
          label="Cancelled or no show"
          note="Last 30 days"
          value={String(
            recent.filter((meeting) => meeting.status !== "booked").length,
          )}
          icon={CalendarX2}
        />
      </div>

      <div className="mt-8 mb-3 flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold tracking-[-0.02em]">
          Next meetings
        </h2>
        {ahead.length > 5 ? (
          <Button asChild variant="admin-ghost" size="admin-sm">
            <Link href="/super-admin/meetings">
              See all
              <ArrowRight />
            </Link>
          </Button>
        ) : null}
      </div>
      {ahead.length ? (
        <UpcomingList
          meetings={ahead.slice(0, 5)}
          timezone={settings.timezone}
          now={now}
        />
      ) : (
        <EmptyState
          icon={CalendarDays}
          title="No upcoming meetings"
          description="New bookings show up here."
        />
      )}
    </>
  );
}
