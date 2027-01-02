import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CareersCard, CareersScreen } from "@/components/gamma/careers-hero";
import { InterviewPicker } from "@/components/gamma/interview-picker";
import { bookingByToken, openSlots } from "@/lib/hiring/booking";
import { whenText, zoneName } from "@/lib/hiring/email";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your interview",
  robots: { index: false, follow: false },
};

type Props = { params: Promise<{ token: string }> };

// A candidate's private page: pick a time for the interview, move it, or
// cancel. The link in their email is the only way in.
export default async function InterviewPage({ params }: Props) {
  const { token } = await params;
  const booking = await bookingByToken(token);
  if (!booking) notFound();

  const open = booking.status === "cancelled" ? null : await openSlots(booking);
  const zone = zoneName(new Date(), booking.timezone);

  return (
    <CareersScreen>
      <div className="grid w-full items-center gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)] lg:gap-16">
        <div className="min-w-0">
          <p className="t-eyebrow text-dim-dark">Interview</p>
          <h1
            className={`font-display text-dark-head mt-4 leading-[0.94] font-bold tracking-[-0.05em] text-balance uppercase ${
              booking.role.length > 26
                ? "text-[clamp(30px,min(3.8vw,6.2vh),56px)]"
                : "text-[clamp(34px,min(5.2vw,8.5vh),76px)]"
            }`}
          >
            {booking.role}
          </h1>
          <p className="text-dark-body mt-4 text-[15px] leading-6">
            {booking.durationMinutes} minute video call on Google Meet with{" "}
            {booking.interviewerName}
          </p>
          {booking.message.trim() && booking.status === "invited" ? (
            <p className="text-dark-body border-dark-line mt-6 max-w-[52ch] border-l-2 pl-4 text-[14.5px] leading-[1.65] whitespace-pre-line">
              {booking.message.trim()}
            </p>
          ) : null}
        </div>

        <CareersCard className="min-w-0 p-5 sm:p-[clamp(20px,2.2vw,28px)]">
          {booking.status === "cancelled" ? (
            <>
              <h2 className="text-dark-head text-[19px] leading-6 font-semibold tracking-[-0.02em]">
                This interview is cancelled
              </h2>
              <p className="text-dark-body mt-2 text-[14px] leading-[1.6]">
                Reply to our email if you would like to talk about another time.
              </p>
            </>
          ) : (
            <InterviewPicker
              token={booking.token}
              timezone={booking.timezone}
              zone={zone}
              durationMinutes={booking.durationMinutes}
              slots={open?.ok ? open.slots : []}
              unavailable={!open?.ok}
              booked={
                booking.status === "booked" && booking.startsAt
                  ? { when: whenText(booking), meetUrl: booking.meetUrl }
                  : null
              }
            />
          )}
        </CareersCard>
      </div>
    </CareersScreen>
  );
}
