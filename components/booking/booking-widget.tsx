"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { track } from "@vercel/analytics";
import {
  ArrowLeft,
  ArrowRight,
  CalendarPlus,
  Check,
  Loader2,
  RotateCw,
} from "lucide-react";

import {
  BookingShell,
  StepHeading,
  WhenCard,
} from "@/components/booking/booking-shell";
import { QuestionFields } from "@/components/booking/question-fields";
import { SlotPicker } from "@/components/booking/slot-picker";
import { CalendlyEmbed } from "@/components/common/calendly-embed";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  browserTimezone,
  postBooking,
  useCalendar,
} from "@/lib/booking/client";
import { googleCalendarUrl } from "@/lib/booking/invite";
import { parseAnswers, type AnswerDraft } from "@/lib/booking/questions";
import { formatRange, formatShortDay } from "@/lib/booking/schedule";
import type { PublicCalendar, PublicMeeting } from "@/lib/booking/types";
import { booking } from "@/lib/content/booking";
import { site } from "@/lib/content/site";

const ENTER = "animate-in fade-in slide-in-from-right-3 duration-300";

type Done = { meeting: PublicMeeting; email: string; emailed: boolean };

export function BookingWidget() {
  const { state, refresh } = useCalendar();

  if (state.status === "not_set_up") {
    return (
      <div className="border-line overflow-hidden rounded-[22px] border bg-white">
        <CalendlyEmbed url={site.calendly} />
      </div>
    );
  }

  if (state.status === "loading") {
    return (
      <BookingShell host={null} timezone={null} step={0}>
        <div aria-busy="true" aria-label="Loading the calendar">
          <Skeleton className="h-8 w-64 max-w-full" />
          <Skeleton className="mt-3 h-4 w-80 max-w-full" />
          <div className="mt-8 grid gap-5 sm:grid-cols-2">
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="h-[52px] rounded-[12px]" />
            ))}
            <Skeleton className="h-28 rounded-[12px] sm:col-span-2" />
          </div>
        </div>
      </BookingShell>
    );
  }

  if (state.status === "error") {
    return (
      <BookingShell host={null} timezone={null}>
        <StepHeading title={booking.broken.title} lead={booking.broken.body} />
        <Button
          type="button"
          variant="marketing"
          size="marketing"
          data-button-fill
          onClick={() => void refresh()}
        >
          <RotateCw />
          <span>{booking.broken.retry}</span>
        </Button>
      </BookingShell>
    );
  }

  return <BookingSteps calendar={state.calendar} refresh={refresh} />;
}

function BookingSteps({
  calendar,
  refresh,
}: {
  calendar: PublicCalendar;
  refresh: () => Promise<unknown>;
}) {
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<AnswerDraft>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [timezone, setTimezone] = useState(browserTimezone);
  const [slot, setSlot] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const trapRef = useRef<HTMLInputElement>(null);
  const shownStep = useRef(0);

  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    const heading = headingRef.current;
    heading?.focus({ preventScroll: true });
    if (heading && heading.getBoundingClientRect().top < 90)
      window.scrollBy({ top: heading.getBoundingClientRect().top - 110 });
  }, [step]);

  function showErrors(next: Record<string, string>) {
    setErrors(next);
    setNotice(booking.form.fix);
    requestAnimationFrame(() => {
      const bad = calendar.questions.find((question) => next[question.id]);
      formRef.current
        ?.querySelector<HTMLElement>(
          `[data-question="${bad?.id}"] :is(input, textarea, button)`,
        )
        ?.focus();
    });
  }

  function submitAnswers(event: FormEvent) {
    event.preventDefault();
    const parsed = parseAnswers(calendar.questions, draft);
    if (!parsed.ok) return showErrors(parsed.errors);
    setErrors({});
    setNotice("");
    setStep(1);
  }

  async function confirm() {
    const parsed = parseAnswers(calendar.questions, draft);
    if (!slot || sending || !parsed.ok) return;
    setSending(true);
    setNotice("");

    const reply = await postBooking("/api/booking", {
      startsAt: slot,
      timezone,
      answers: draft,
      website: trapRef.current?.value ?? "",
    });
    setSending(false);

    if (reply.ok && reply.meeting) {
      setDone({
        meeting: reply.meeting,
        email: parsed.email,
        emailed: reply.emailed ?? false,
      });
      setStep(2);
      track("Call booked");
      return;
    }

    if (reply.errors) {
      await refresh();
      setStep(0);
      showErrors(reply.errors);
      return;
    }
    if (reply.reason === "slot_taken") {
      setSlot(null);
      await refresh();
    }
    setNotice(reply.error ?? booking.broken.body);
  }

  if (!calendar.isAccepting && !done) {
    return (
      <BookingShell host={calendar} timezone={timezone}>
        <StepHeading
          title={booking.closed.title(calendar.hostName)}
          lead={booking.closed.body}
        />
        <Button asChild variant="marketing" size="marketing" data-button-fill>
          <a href={`mailto:${site.email}`}>
            <span>{site.email}</span>
          </a>
        </Button>
      </BookingShell>
    );
  }

  const picked = slot
    ? {
        startsAt: slot,
        endsAt: new Date(
          new Date(slot).getTime() + calendar.durationMinutes * 60_000,
        ).toISOString(),
      }
    : null;

  return (
    <BookingShell
      host={calendar}
      timezone={timezone}
      step={step}
      when={step === 1 ? picked : null}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute left-[-9999px] size-0 overflow-hidden"
      >
        <input
          ref={trapRef}
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
        />
      </div>

      {step === 0 ? (
        <form ref={formRef} noValidate onSubmit={submitAnswers}>
          <StepHeading
            ref={headingRef}
            title={booking.form.title}
            lead={booking.form.lead(calendar.hostName)}
          />
          <QuestionFields
            questions={calendar.questions}
            draft={draft}
            errors={errors}
            onChange={(id, value) => {
              setDraft((current) => ({ ...current, [id]: value }));
              if (errors[id])
                setErrors((current) => {
                  const next = { ...current };
                  delete next[id];
                  return next;
                });
            }}
          />
          <div className="border-line mt-8 flex flex-col gap-4 border-t pt-6 sm:flex-row sm:items-center sm:justify-between">
            <p aria-live="polite" className="text-[13px]">
              {notice && Object.keys(errors).length ? (
                <span className="font-medium text-[#c2410c]">{notice}</span>
              ) : (
                <span className="text-dim">{booking.form.privacy}</span>
              )}
            </p>
            <Button
              type="submit"
              variant="marketing"
              size="marketing"
              data-button-fill
              className="max-sm:w-full"
            >
              <span>{booking.form.next}</span>
              <ArrowRight />
            </Button>
          </div>
        </form>
      ) : null}

      {step === 1 ? (
        <div className={ENTER}>
          <StepHeading ref={headingRef} title={booking.time.title}>
            <Button
              type="button"
              variant="bare"
              size="none"
              onClick={() => {
                setNotice("");
                setStep(0);
              }}
              className="text-ink-soft hover:text-green-ink -ml-1 min-h-9 gap-1.5 px-1"
            >
              <ArrowLeft className="size-4" />
              <span className="text-[14px] font-medium">
                {booking.time.back}
              </span>
            </Button>
          </StepHeading>

          <SlotPicker
            slots={calendar.slots}
            timezone={timezone}
            onTimezone={setTimezone}
            value={slot}
            onChange={(next) => {
              setSlot(next);
              setNotice("");
            }}
          />

          <div className="border-line mt-7 flex flex-col gap-4 border-t pt-6 sm:flex-row sm:items-center sm:justify-between">
            <p aria-live="polite" className="text-[14px]">
              {notice ? (
                <span className="font-medium text-[#c2410c]">{notice}</span>
              ) : picked ? (
                <span className="text-ink font-semibold tabular-nums">
                  {formatShortDay(picked.startsAt, timezone)},{" "}
                  {formatRange(picked, timezone)}
                </span>
              ) : (
                <span className="text-dim">{booking.time.empty}</span>
              )}
            </p>
            <Button
              type="button"
              variant="marketing"
              size="marketing"
              data-button-fill
              disabled={!slot || sending}
              onClick={() => void confirm()}
              className="max-sm:w-full"
            >
              {sending ? <Loader2 className="animate-spin" /> : null}
              <span>
                {sending ? booking.time.confirming : booking.time.confirm}
              </span>
            </Button>
          </div>
        </div>
      ) : null}

      {step === 2 && done ? (
        <div className={ENTER}>
          <span className="bg-green-tint text-green-ink mb-6 grid size-14 place-items-center rounded-full">
            <Check className="size-7" strokeWidth={2.6} />
          </span>
          <StepHeading
            ref={headingRef}
            title={booking.done.title(done.meeting.name.split(/\s+/)[0])}
            lead={
              done.emailed ? booking.done.mail(done.email) : booking.done.noMail
            }
          />
          <WhenCard meeting={done.meeting} timezone={timezone} />
          <AddToCalendar meeting={done.meeting} />
          <p className="border-line mt-8 border-t pt-5 text-[14px]">
            <a
              href={`/book/manage/${done.meeting.token}`}
              className="text-ink-soft hover:text-green-ink underline underline-offset-4 transition-colors duration-200"
            >
              {booking.done.manage}
            </a>
          </p>
        </div>
      ) : null}
    </BookingShell>
  );
}

export function AddToCalendar({ meeting }: { meeting: PublicMeeting }) {
  return (
    <div className="mt-5 flex flex-wrap gap-2.5">
      {[
        {
          label: booking.done.google,
          href: googleCalendarUrl(meeting, meeting),
        },
        {
          label: booking.done.other,
          href: `/api/booking/invite?token=${meeting.token}`,
        },
      ].map((link) => (
        <Button
          key={link.label}
          asChild
          variant="bare"
          size="none"
          className="border-line text-ink hover:border-green-ink hover:bg-green-tint/40 h-11 gap-2 rounded-full border bg-white px-5 text-[14px] font-semibold transition-colors duration-200"
        >
          <a href={link.href} target="_blank" rel="noreferrer">
            <CalendarPlus className="text-green-ink" />
            {link.label}
          </a>
        </Button>
      ))}
    </div>
  );
}
