import type { Metadata } from "next";

import { PageHeading } from "@/components/admin/page-heading";
import { CalendarSettings } from "@/components/super-admin/calendar-settings";
import { CalendarMissing } from "@/components/super-admin/parts";
import { getBookingCalendar } from "@/data/booking";
import { requireSuperAdmin } from "@/data/super-admin";
import { dayKey } from "@/lib/booking/schedule";

export const metadata: Metadata = { title: "Calendar settings" };

const TABS = ["availability", "meeting", "questions"];

export default async function CalendarPage({
  searchParams,
}: PageProps<"/super-admin/calendar">) {
  await requireSuperAdmin();
  const [{ tab }, calendar] = await Promise.all([
    searchParams,
    getBookingCalendar(),
  ]);
  const now = new Date();

  return (
    <>
      <PageHeading title="Calendar settings" />
      {calendar.ok ? (
        <CalendarSettings
          settings={calendar.data.settings}
          blocks={calendar.data.blocks.filter(
            (block) => new Date(block.endsAt).getTime() > now.getTime(),
          )}
          questions={calendar.data.questions}
          today={dayKey(now, calendar.data.settings.timezone)}
          tab={TABS.find((known) => known === tab) ?? TABS[0]}
        />
      ) : (
        <CalendarMissing />
      )}
    </>
  );
}
