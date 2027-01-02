import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BrandLogo } from "@/components/common/brand-logo";
import { CareersRays } from "@/components/gamma/careers-hero";
import { InterviewPicker } from "@/components/gamma/interview-picker";
import { bookingByToken, openSlots } from "@/lib/hiring/booking";
import { zoneName } from "@/lib/hiring/email";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your interview",
  robots: { index: false, follow: false },
};

type Props = { params: Promise<{ token: string }> };

// A candidate's private page: pick a time for the interview, move it, or
// cancel. The link in their email is the only way in, so there is no menu.
export default async function InterviewPage({ params }: Props) {
  const { token } = await params;
  const booking = await bookingByToken(token);
  if (!booking) notFound();

  const open = booking.status === "cancelled" ? null : await openSlots(booking);

  return (
    <main className="bg-dark relative isolate flex min-h-[100dvh] flex-col items-center overflow-clip px-4 pt-7 pb-10 sm:px-6">
      <CareersRays />
      <BrandLogo tone="light" priority className="h-[20px]" />
      <div className="my-auto flex w-full justify-center pt-7">
        <InterviewPicker
          token={booking.token}
          role={booking.role}
          interviewer={booking.interviewerName}
          message={booking.status === "invited" ? booking.message.trim() : ""}
          timezone={booking.timezone}
          zone={zoneName(new Date(), booking.timezone)}
          durationMinutes={booking.durationMinutes}
          slots={open?.ok ? open.slots : []}
          unavailable={open !== null && !open.ok}
          cancelled={booking.status === "cancelled"}
          booked={
            booking.status === "booked" && booking.startsAt && booking.endsAt
              ? {
                  startsAt: booking.startsAt,
                  endsAt: booking.endsAt,
                  meetUrl: booking.meetUrl,
                }
              : null
          }
        />
      </div>
    </main>
  );
}
