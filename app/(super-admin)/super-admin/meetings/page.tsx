import type { Metadata } from "next";

import { PageHeading } from "@/components/admin/page-heading";
import { MeetingsBoard } from "@/components/super-admin/meetings-board";
import { CalendarMissing } from "@/components/super-admin/parts";
import { getBookingCalendar, listMeetings } from "@/data/booking";
import { requireSuperAdmin } from "@/data/super-admin";
import { isUuid } from "@/lib/projects/validation";

export const metadata: Metadata = { title: "Meetings" };

export default async function MeetingsPage({
  searchParams,
}: PageProps<"/super-admin/meetings">) {
  await requireSuperAdmin();
  const [{ open }, calendar, list] = await Promise.all([
    searchParams,
    getBookingCalendar(),
    listMeetings(),
  ]);

  return (
    <>
      <PageHeading title="Meetings" />
      {calendar.ok && list.ok ? (
        <MeetingsBoard
          meetings={list.data}
          hostName={calendar.data.settings.hostName}
          meetingUrl={calendar.data.settings.meetingUrl}
          timezone={calendar.data.settings.timezone}
          now={new Date().getTime()}
          openId={typeof open === "string" && isUuid(open) ? open : null}
        />
      ) : (
        <CalendarMissing />
      )}
    </>
  );
}
