import Image from "next/image";
import { Check, Clock, Globe, Video } from "lucide-react";

import { booking } from "@/lib/content/booking";
import { formatDay, formatRange, zoneLabel } from "@/lib/booking/schedule";
import type { Interval } from "@/lib/booking/schedule";
import { cn } from "@/lib/utils";

export type ShellHost = {
  hostName: string;
  hostTitle: string;
  meetingTitle: string;
  durationMinutes: number;
};

export function BookingShell({
  host,
  timezone,
  step,
  when,
  children,
}: {
  host: ShellHost | null;
  timezone: string | null;
  step?: number;
  when?: Interval | null;
  children: React.ReactNode;
}) {
  return (
    <div className="border-line overflow-hidden rounded-[22px] border bg-white shadow-[0_1px_2px_rgba(20,23,26,0.05),0_48px_100px_-52px_rgba(10,11,12,0.55)] lg:grid lg:grid-cols-[332px_minmax(0,1fr)]">
      <aside className="bg-dark relative isolate overflow-hidden">
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10"
          style={{
            background:
              "radial-gradient(90% 46% at 100% 0%, rgba(47,232,92,0.26) 0%, rgba(47,232,92,0.05) 52%, transparent 76%)",
          }}
        />

        <div className="flex items-center gap-4 p-5 sm:p-6 lg:block lg:p-0">
          <div className="relative size-[76px] shrink-0 overflow-hidden rounded-[16px] lg:h-[322px] lg:w-full lg:rounded-none">
            <Image
              src={booking.photo}
              alt={host?.hostName ?? ""}
              fill
              priority
              sizes="(min-width: 1024px) 332px, 76px"
              className="object-cover object-[50%_22%] lg:mask-[linear-gradient(#000_54%,transparent_97%)] lg:mix-blend-luminosity"
            />
          </div>

          <div className="relative min-w-0 lg:-mt-14 lg:px-7">
            <p className="t-eyebrow text-brand">
              {host?.meetingTitle ?? "Meeting"}
            </p>
            <p className="font-display text-dark-head mt-2 truncate text-[26px] leading-[1.02] font-bold tracking-[-0.045em] uppercase lg:text-[38px]">
              {host?.hostName ?? " "}
            </p>
            <p className="text-dark-body mt-1.5 truncate text-[13.5px]">
              {host?.hostTitle ?? " "}
            </p>
          </div>
        </div>

        <div className="border-dark-line border-t px-5 py-4 sm:px-6 lg:mx-7 lg:mt-6 lg:px-0 lg:py-5">
          <ul className="text-dark-body flex flex-wrap gap-x-5 gap-y-2.5 text-[13.5px] lg:flex-col lg:gap-y-3">
            <Fact icon={Clock}>
              {host ? `${host.durationMinutes} minutes` : " "}
            </Fact>
            <Fact icon={Video}>{booking.facts.video}</Fact>
            {timezone ? (
              <Fact icon={Globe} className="max-sm:hidden">
                {zoneLabel(new Date(), timezone)}
              </Fact>
            ) : null}
          </ul>
        </div>

        {when && timezone ? (
          <div className="px-5 pb-5 sm:px-6 lg:px-7 lg:pb-6">
            <div className="border-brand/35 bg-brand/[0.09] animate-in fade-in slide-in-from-bottom-2 rounded-[14px] border px-4 py-3.5 duration-300">
              <p className="text-dark-head text-[14.5px] leading-[1.4] font-semibold">
                {formatDay(when.startsAt, timezone)}
              </p>
              <p className="text-brand mt-0.5 text-[14.5px] font-semibold tabular-nums">
                {formatRange(when, timezone)}
              </p>
            </div>
          </div>
        ) : null}

        {step !== undefined ? (
          <ol className="border-dark-line hidden space-y-3.5 border-t py-6 lg:mx-7 lg:block">
            {booking.steps.map((label, index) => {
              const done = index < step || step === booking.steps.length - 1;
              const current = index === step && !done;
              return (
                <li
                  key={label}
                  aria-current={current ? "step" : undefined}
                  className="flex items-center gap-3"
                >
                  <span
                    className={cn(
                      "grid size-6 place-items-center rounded-full border font-mono text-[10.5px] transition-colors duration-300",
                      done
                        ? "border-brand bg-brand text-ink"
                        : current
                          ? "border-brand text-brand"
                          : "border-dark-line-strong text-dim-dark",
                    )}
                  >
                    {done ? (
                      <Check className="size-3.5" strokeWidth={3} />
                    ) : (
                      index + 1
                    )}
                  </span>
                  <span
                    className={cn(
                      "text-[13.5px] font-medium",
                      done || current ? "text-dark-head" : "text-dim-dark",
                    )}
                  >
                    {label}
                  </span>
                </li>
              );
            })}
          </ol>
        ) : null}
      </aside>

      <div className="min-w-0 p-[clamp(20px,3.4vw,40px)]">{children}</div>
    </div>
  );
}

function Fact({
  icon: Icon,
  className,
  children,
}: {
  icon: typeof Clock;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <li className={cn("flex items-center gap-2.5", className)}>
      <Icon className="text-brand size-4 shrink-0" />
      <span>{children}</span>
    </li>
  );
}

export function StepHeading({
  title,
  lead,
  children,
  ref,
}: {
  title: string;
  lead?: string;
  children?: React.ReactNode;
  ref?: React.Ref<HTMLHeadingElement>;
}) {
  return (
    <div className="mb-7 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h2
          ref={ref}
          tabIndex={-1}
          className="font-display text-ink text-[clamp(23px,2.6vw,30px)] leading-[1.1] font-bold tracking-[-0.04em] outline-none!"
        >
          {title}
        </h2>
        {lead ? (
          <p className="text-ink-soft mt-2 text-[15px] leading-[1.55]">
            {lead}
          </p>
        ) : null}
      </div>
      {children}
    </div>
  );
}

export function WhenCard({
  meeting,
  timezone,
  struck,
}: {
  meeting: Interval;
  timezone: string;
  struck?: boolean;
}) {
  return (
    <div className="border-l-brand bg-ground rounded-[16px] border-l-4 px-6 py-5">
      <p
        className={cn(
          "font-display text-ink text-[clamp(19px,2.2vw,24px)] leading-[1.2] font-bold tracking-[-0.035em]",
          struck && "text-dim line-through",
        )}
      >
        {formatDay(meeting.startsAt, timezone)}
      </p>
      <p
        className={cn(
          "text-green-ink mt-1.5 text-[17px] font-semibold tabular-nums",
          struck && "text-dim line-through",
        )}
      >
        {formatRange(meeting, timezone)}
      </p>
      <p className="text-dim mt-1 text-[13.5px]">
        {zoneLabel(meeting.startsAt, timezone)}
      </p>
    </div>
  );
}
