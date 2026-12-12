"use client";

import { useState } from "react";
import { ArrowLeft, Check, Loader2, Video } from "lucide-react";

import {
  BookingShell,
  StepHeading,
  WhenCard,
} from "@/components/booking/booking-shell";
import { AddToCalendar } from "@/components/booking/booking-widget";
import { SlotPicker } from "@/components/booking/slot-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { postBooking, useCalendar } from "@/lib/booking/client";
import { formatRange, formatShortDay } from "@/lib/booking/schedule";
import type { MeetingPhase, PublicMeeting } from "@/lib/booking/types";
import { booking } from "@/lib/content/booking";

const { manage } = booking;

const QUIET =
  "border-line text-ink hover:border-line-strong h-12 rounded-full border bg-white px-6 text-[15px] font-semibold transition-colors duration-200";
const STRONG = "text-[15px] font-semibold";

export function ManageWidget({
  initial,
  phase,
}: {
  initial: PublicMeeting;
  phase: MeetingPhase;
}) {
  const [meeting, setMeeting] = useState(initial);
  const [timezone, setTimezone] = useState(initial.timezone);
  const [moving, setMoving] = useState(false);
  const [moved, setMoved] = useState(false);
  const cancelled = meeting.status === "cancelled";

  if (cancelled || phase === "past") {
    return (
      <BookingShell host={meeting} timezone={timezone}>
        <StepHeading
          title={cancelled ? manage.cancelledTitle : manage.pastTitle}
          lead={cancelled ? manage.cancelledBody : manage.pastBody}
        />
        <WhenCard meeting={meeting} timezone={timezone} struck={cancelled} />
        <Button
          asChild
          variant="marketing"
          size="marketing"
          data-button-fill
          className="mt-7"
        >
          <a href="/book">
            <span>{manage.bookAgain}</span>
          </a>
        </Button>
      </BookingShell>
    );
  }

  if (moving) {
    return (
      <MoveStep
        meeting={meeting}
        timezone={timezone}
        onTimezone={setTimezone}
        onBack={() => setMoving(false)}
        onMoved={(next) => {
          setMeeting(next);
          setMoving(false);
          setMoved(true);
        }}
      />
    );
  }

  return (
    <BookingShell host={meeting} timezone={timezone}>
      {moved ? (
        <span className="bg-green-tint text-green-ink mb-6 grid size-14 place-items-center rounded-full">
          <Check className="size-7" strokeWidth={2.6} />
        </span>
      ) : null}
      <StepHeading
        title={
          moved ? manage.moved : manage.title(meeting.name.split(/\s+/)[0])
        }
        lead={moved ? manage.movedBody : undefined}
      />
      <WhenCard meeting={meeting} timezone={timezone} />
      <AddToCalendar meeting={meeting} />

      <div className="border-line mt-8 flex flex-wrap gap-3 border-t pt-6">
        {meeting.meetingUrl ? (
          <Button asChild variant="bare" size="none" className={QUIET}>
            <a href={meeting.meetingUrl} target="_blank" rel="noreferrer">
              <Video className="text-green-ink" />
              {manage.join}
            </a>
          </Button>
        ) : null}
        <Button
          type="button"
          variant="marketing"
          size="marketing"
          data-button-fill
          onClick={() => {
            setMoved(false);
            setMoving(true);
          }}
        >
          <span>{manage.move}</span>
        </Button>
        <CancelDialog meeting={meeting} onCancelled={setMeeting} />
      </div>
    </BookingShell>
  );
}

function MoveStep({
  meeting,
  timezone,
  onTimezone,
  onBack,
  onMoved,
}: {
  meeting: PublicMeeting;
  timezone: string;
  onTimezone: (timezone: string) => void;
  onBack: () => void;
  onMoved: (meeting: PublicMeeting) => void;
}) {
  const { state, refresh } = useCalendar(meeting.token);
  const [slot, setSlot] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [sending, setSending] = useState(false);
  const picked = slot
    ? {
        startsAt: slot,
        endsAt: new Date(
          new Date(slot).getTime() + meeting.durationMinutes * 60_000,
        ).toISOString(),
      }
    : null;

  async function confirm() {
    if (!slot || sending) return;
    setSending(true);
    setNotice("");
    const reply = await postBooking("/api/booking/manage", {
      action: "move",
      token: meeting.token,
      startsAt: slot,
      timezone,
    });
    setSending(false);
    if (reply.ok && reply.meeting) return onMoved(reply.meeting);
    setNotice(reply.error ?? booking.broken.body);
    if (reply.reason === "slot_taken") {
      setSlot(null);
      await refresh();
    }
  }

  return (
    <BookingShell host={meeting} timezone={timezone} when={picked}>
      <StepHeading
        title={manage.moveTitle}
        lead={`Now: ${formatShortDay(meeting.startsAt, timezone)}, ${formatRange(meeting, timezone)}`}
      >
        <Button
          type="button"
          variant="bare"
          size="none"
          onClick={onBack}
          className="text-ink-soft hover:text-green-ink -ml-1 min-h-9 gap-1.5 px-1"
        >
          <ArrowLeft className="size-4" />
          <span className="text-[14px] font-medium">{manage.keep}</span>
        </Button>
      </StepHeading>

      {state.status === "ready" ? (
        <SlotPicker
          slots={state.calendar.slots.filter(
            (item) => item !== meeting.startsAt,
          )}
          timezone={timezone}
          onTimezone={onTimezone}
          value={slot}
          onChange={(next) => {
            setSlot(next);
            setNotice("");
          }}
        />
      ) : state.status === "loading" ? (
        <Skeleton className="h-80 rounded-[16px]" />
      ) : (
        <p className="text-ink-soft text-[15px]">{booking.broken.body}</p>
      )}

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
          <span>{sending ? manage.moving : manage.moveConfirm}</span>
        </Button>
      </div>
    </BookingShell>
  );
}

function CancelDialog({
  meeting,
  onCancelled,
}: {
  meeting: PublicMeeting;
  onCancelled: (meeting: PublicMeeting) => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    if (sending) return;
    setSending(true);
    setError("");
    const reply = await postBooking("/api/booking/manage", {
      action: "cancel",
      token: meeting.token,
      reason,
    });
    setSending(false);
    if (reply.ok && reply.meeting) {
      setOpen(false);
      onCancelled(reply.meeting);
      return;
    }
    setError(reply.error ?? booking.broken.body);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        variant="bare"
        size="none"
        className={QUIET}
        onClick={() => setOpen(true)}
      >
        <span className={STRONG}>{manage.cancel}</span>
      </Button>
      <DialogContent
        showCloseButton={false}
        overlayClassName="bg-black/45"
        className="gap-0 rounded-[20px] p-6 sm:max-w-md"
      >
        <DialogTitle className="font-display text-ink text-[22px] leading-[1.2] font-bold tracking-[-0.035em]">
          {manage.dialogTitle}
        </DialogTitle>
        <DialogDescription className="text-ink-soft mt-2 text-[15px]">
          {formatShortDay(meeting.startsAt, meeting.timezone)},{" "}
          {formatRange(meeting, meeting.timezone)}
        </DialogDescription>
        <label className="mt-5 block">
          <span className="text-ink mb-2 block text-[14px] font-medium">
            {manage.dialogReason}
          </span>
          <Textarea
            variant="bare"
            rows={3}
            maxLength={1000}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className="border-line text-ink focus:border-green-ink/55 resize-none rounded-[12px] border bg-white px-4 py-3 text-[16px] sm:text-[15px]"
          />
        </label>
        {error ? (
          <p
            role="alert"
            className="mt-3 text-[13.5px] font-medium text-[#c2410c]"
          >
            {error}
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap justify-end gap-2.5">
          <DialogClose asChild>
            <Button type="button" variant="bare" size="none" className={QUIET}>
              <span className={STRONG}>{manage.dialogKeep}</span>
            </Button>
          </DialogClose>
          <Button
            type="button"
            variant="bare"
            size="none"
            disabled={sending}
            onClick={() => void confirm()}
            className="h-12 rounded-full bg-red-600 px-6 text-[15px] font-semibold text-white hover:bg-red-700"
          >
            {sending ? <Loader2 className="animate-spin" /> : null}
            <span className={STRONG}>{manage.dialogConfirm}</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
