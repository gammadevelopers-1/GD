import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ManageWidget } from "@/components/booking/manage-widget";
import {
  getBookingCalendar,
  getMeetingByToken,
  toPublicMeeting,
} from "@/data/booking";
import { phaseOf } from "@/lib/booking/types";
import { booking } from "@/lib/content/booking";
import { isUuid } from "@/lib/projects/validation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: booking.manage.eyebrow,
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function ManageMeetingPage({
  params,
}: PageProps<"/book/manage/[token]">) {
  const { token } = await params;
  if (!isUuid(token)) notFound();

  const [calendar, found] = await Promise.all([
    getBookingCalendar(),
    getMeetingByToken(token),
  ]);
  if (!calendar.ok || !found.ok) throw new Error("The calendar did not load.");
  if (!found.data) notFound();

  return (
    <main id="top" className="bg-ground">
      <section
        id="hero"
        className="bg-dark relative isolate flex flex-col overflow-hidden"
      >
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10"
          style={{
            background:
              "radial-gradient(70% 120% at 0% 0%, rgba(47,232,92,0.2) 0%, rgba(47,232,92,0.04) 44%, transparent 70%)",
          }}
        />
        <div aria-hidden className="h-[72px] shrink-0" />
        <div className="mx-auto w-full max-w-[1180px] px-6 pt-[clamp(24px,3vw,44px)] pb-[clamp(140px,13vw,180px)] text-center">
          <p className="t-eyebrow text-dim-dark">{booking.manage.eyebrow}</p>
          <h1 className="font-display mt-5 text-[clamp(32px,4.6vw,58px)] leading-[0.96] font-bold tracking-[-0.05em] uppercase">
            <span className="text-dark-head block">
              {booking.manage.heading.one}
            </span>
            <span className="text-brand block">
              {booking.manage.heading.two}
            </span>
          </h1>
        </div>
      </section>

      <section className="relative z-10 mx-auto -mt-[clamp(100px,9.5vw,132px)] w-full max-w-[1080px] px-4 pb-[clamp(52px,6vw,96px)] sm:px-6">
        <ManageWidget
          initial={toPublicMeeting(found.data, calendar.data.settings)}
          phase={phaseOf(found.data, new Date().getTime())}
        />
      </section>
    </main>
  );
}
