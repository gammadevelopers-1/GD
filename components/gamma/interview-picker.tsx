"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CalendarCheck, Check, Clock, Globe, Video, X } from "lucide-react";

import { SlotPicker } from "@/components/booking/slot-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDay, formatRange, formatShortDay } from "@/lib/booking/schedule";
import { cn } from "@/lib/utils";

const CARD =
  "border-line rounded-[22px] border bg-white shadow-[0_1px_2px_rgba(20,23,26,0.05),0_40px_90px_-56px_rgba(10,11,12,0.45)]";
const QUIET =
  "border-line text-ink hover:border-line-strong h-12 rounded-full border bg-white px-6 text-[15px] font-semibold transition-colors duration-200";
const TITLE =
  "font-display text-ink text-[clamp(24px,2.6vw,30px)] leading-[1.12] font-bold tracking-[-0.04em] text-balance";
const LEAD = "text-ink-soft text-[15px] leading-[1.55]";

type Props = {
  token: string;
  role: string;
  interviewer: string;
  message: string;
  timezone: string;
  zone: string;
  durationMinutes: number;
  slots: string[];
  unavailable: boolean;
  cancelled: boolean;
  booked: { startsAt: string; endsAt: string; meetUrl: string | null } | null;
};

export function InterviewPicker({
  token,
  role,
  interviewer,
  message,
  timezone,
  zone,
  durationMinutes,
  slots,
  unavailable,
  cancelled,
  booked,
}: Props) {
  const router = useRouter();
  const [changing, setChanging] = useState(false);
  const [asking, setAsking] = useState(false);
  const [posting, setPosting] = useState(false);
  // The page reloads its booking after a change; until the new one is in,
  // the old time must not flash back.
  const [refreshing, startRefresh] = useTransition();
  const sending = posting || refreshing;
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  // Someone else may have taken it since.
  const chosen = picked && slots.includes(picked) ? picked : null;

  async function send(body: Record<string, string>) {
    setPosting(true);
    setError("");
    try {
      const response = await fetch("/api/hiring/interview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, ...body }),
      });
      const result = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!response.ok || !result?.ok) {
        setError(result?.error || "That did not go through. Try again.");
        router.refresh();
        return;
      }
      startRefresh(() => {
        setChanging(false);
        setAsking(false);
        setPicked(null);
        router.refresh();
      });
    } catch {
      setError("That did not go through. Check your internet and try again.");
    } finally {
      setPosting(false);
    }
  }

  const problem = error ? (
    <p
      role="alert"
      className="text-[14px] leading-[1.5] font-medium text-[#c2410c]"
    >
      {error}
    </p>
  ) : null;

  if (cancelled)
    return (
      <Notice icon={X} title="This interview is cancelled">
        <p className={cn(LEAD, "mt-3")}>
          Reply to our email if you would like to talk about another time.
        </p>
      </Notice>
    );

  if (booked && !changing)
    return (
      <Notice icon={Check} good title="You are booked">
        <p className={cn(LEAD, "mt-3")}>
          {role} interview with {interviewer}. The invite is in your email and
          calendar.
        </p>
        <div className="border-l-brand bg-ground mt-6 rounded-[16px] border-l-4 px-6 py-5 text-left">
          <p className="font-display text-ink text-[clamp(18px,2vw,21px)] leading-[1.25] font-bold tracking-[-0.03em]">
            {formatDay(booked.startsAt, timezone)}
          </p>
          <p className="text-green-ink mt-1 text-[16px] font-semibold tabular-nums">
            {formatRange(booked, timezone)}
          </p>
          <p className="text-dim mt-1 text-[13.5px]">{zone}</p>
        </div>
        {booked.meetUrl ? (
          <Button
            asChild
            variant="marketing"
            size="marketing"
            data-button-fill
            className="mt-6 w-full"
          >
            <a href={booked.meetUrl} target="_blank" rel="noopener noreferrer">
              <Video />
              <span>Join on Google Meet</span>
            </a>
          </Button>
        ) : null}
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Button
            type="button"
            variant="bare"
            size="none"
            className={QUIET}
            onClick={() => setChanging(true)}
          >
            Pick another time
          </Button>
          <Button
            type="button"
            variant="bare"
            size="none"
            className={QUIET}
            onClick={() => setAsking(true)}
          >
            Cancel interview
          </Button>
        </div>
        {problem && !asking ? <div className="mt-4">{problem}</div> : null}

        <Dialog open={asking} onOpenChange={setAsking}>
          <DialogContent className="gap-0 rounded-[20px] bg-white p-6 sm:max-w-md">
            <DialogTitle className="font-display text-ink pr-8 text-[21px] leading-tight font-bold tracking-[-0.035em]">
              Cancel this interview?
            </DialogTitle>
            <DialogDescription className={cn(LEAD, "mt-2")}>
              Your time on {formatShortDay(booked.startsAt, timezone)} goes to
              someone else.
            </DialogDescription>
            {problem ? <div className="mt-4">{problem}</div> : null}
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <DialogClose asChild>
                <Button
                  type="button"
                  variant="bare"
                  size="none"
                  className={QUIET}
                >
                  Keep it
                </Button>
              </DialogClose>
              <Button
                type="button"
                variant="bare"
                size="none"
                disabled={sending}
                onClick={() => send({ action: "cancel" })}
                className="h-12 rounded-full bg-red-600 px-6 text-[15px] font-semibold text-white transition-colors duration-200 hover:bg-red-700"
              >
                {sending ? "Cancelling..." : "Yes, cancel it"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </Notice>
    );

  const end = chosen
    ? new Date(
        new Date(chosen).getTime() + durationMinutes * 60_000,
      ).toISOString()
    : "";

  return (
    <div
      className={cn(
        CARD,
        "w-full max-w-[1040px] lg:grid lg:grid-cols-[300px_minmax(0,1fr)]",
      )}
    >
      <div className="border-line border-b p-6 sm:p-8 lg:border-r lg:border-b-0">
        <p className="text-ink-soft text-[14px] font-medium">{interviewer}</p>
        <h1 className={cn(TITLE, "mt-1 break-words")}>{role} interview</h1>
        <ul className="text-ink-soft mt-5 flex flex-wrap gap-x-5 gap-y-3 text-[14.5px] font-medium lg:flex-col">
          <Fact icon={Clock}>{durationMinutes} minutes</Fact>
          <Fact icon={Video}>Google Meet</Fact>
          <Fact icon={Globe}>{zone}</Fact>
          {booked ? (
            <Fact icon={CalendarCheck}>
              Booked: {formatShortDay(booked.startsAt, timezone)},{" "}
              {formatRange(booked, timezone)}
            </Fact>
          ) : null}
        </ul>
        {message ? (
          <p className="text-ink-soft border-line mt-6 border-t pt-5 text-[14.5px] leading-[1.6] whitespace-pre-line">
            {message}
          </p>
        ) : null}
      </div>

      <div className="min-w-0 p-6 sm:p-8">
        <h2 className="text-ink mb-6 text-[19px] leading-6 font-semibold tracking-[-0.02em]">
          {booked ? "Pick another time" : "Pick a day and time"}
        </h2>
        {unavailable || !slots.length ? (
          <p className={cn(LEAD, "py-10")}>
            {unavailable
              ? "The times cannot be shown right now. Try again in a few minutes."
              : "There are no free times left on these days. Reply to our email and we will find another time."}
          </p>
        ) : (
          <SlotPicker
            slots={slots}
            timezone={timezone}
            value={chosen}
            onChange={setPicked}
          />
        )}

        {problem ? <div className="mt-5">{problem}</div> : null}
        <div
          className={cn(
            "border-line mt-7 flex flex-wrap items-center justify-end gap-x-5 gap-y-3 border-t bg-white pt-5",
            // On a phone the button follows along once a time is picked.
            chosen &&
              "max-md:sticky max-md:bottom-0 max-md:z-10 max-md:-mx-6 max-md:-mb-6 max-md:rounded-b-[22px] max-md:px-6 max-md:pb-5",
          )}
        >
          {chosen ? (
            <p
              aria-live="polite"
              className="text-ink mr-auto text-[15px] font-semibold tabular-nums"
            >
              {formatShortDay(chosen, timezone)},{" "}
              {formatRange({ startsAt: chosen, endsAt: end }, timezone)}
            </p>
          ) : null}
          {booked ? (
            <button
              type="button"
              onClick={() => {
                setChanging(false);
                setError("");
              }}
              className="text-ink-soft hover:text-ink text-[14.5px] font-medium underline-offset-4 hover:underline"
            >
              Keep my time
            </button>
          ) : null}
          <Button
            type="button"
            variant="marketing"
            size="marketing"
            data-button-fill
            disabled={!chosen || sending}
            onClick={() =>
              chosen ? send({ action: "book", startsAt: chosen }) : null
            }
            className="max-sm:w-full"
          >
            <span>{sending ? "Booking..." : "Book this time"}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

function Notice({
  icon: Icon,
  title,
  good,
  children,
}: {
  icon: typeof Check;
  title: string;
  good?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={cn(CARD, "w-full max-w-[520px] p-7 text-center sm:p-10")}>
      <span
        aria-hidden
        className={cn(
          "mx-auto grid size-14 place-items-center rounded-full",
          good ? "bg-green-tint text-green-ink" : "bg-ground text-dim",
        )}
      >
        <Icon className="size-7" strokeWidth={2.4} />
      </span>
      <h1 className={cn(TITLE, "mt-5")}>{title}</h1>
      {children}
    </div>
  );
}

function Fact({
  icon: Icon,
  children,
}: {
  icon: typeof Clock;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-2.5">
      <Icon className="text-dim size-[18px] shrink-0" />
      <span>{children}</span>
    </li>
  );
}
