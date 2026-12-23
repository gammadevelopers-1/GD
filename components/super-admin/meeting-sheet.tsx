"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import {
  ArrowLeft,
  BellRing,
  CalendarClock,
  CalendarX2,
  Loader2,
  UserRoundCheck,
  UserRoundX,
  Video,
} from "lucide-react";
import { toast } from "sonner";

import {
  cancelMeetingAsHost,
  loadMeeting,
  loadSlots,
  markNoShow,
  rescheduleMeeting,
  saveNote,
  sendReminderNow,
  type ActionResult,
} from "@/app/(super-admin)/super-admin/actions";
import { Modal } from "@/components/admin/projects/modal";
import { SlotPicker } from "@/components/booking/slot-picker";
import {
  Field,
  MeetingStatusPill,
  MonoLabel,
  Pill,
} from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { Tone } from "@/lib/admin-ui";
import {
  formatDay,
  formatRange,
  formatShortDay,
  formatTime,
  zoneLabel,
} from "@/lib/booking/schedule";
import {
  phaseOf,
  type MeetingDetail,
  type MeetingEmailLog,
  type MeetingEvent,
} from "@/lib/booking/types";

const EVENT_TEXT: Record<MeetingEvent["kind"], string> = {
  booked: "Booked",
  moved: "Moved",
  cancelled: "Cancelled",
  no_show: "Marked as no show",
  reopened: "Marked as happened",
};

const MAIL_TEXT: Record<MeetingEmailLog["kind"], string> = {
  booked: "Confirmation email",
  moved: "New time email",
  cancelled: "Cancellation email",
  reminder: "Reminder email",
};

const MAIL_STATUS: Record<
  MeetingEmailLog["status"],
  { tone: Tone; text: string }
> = {
  sent: { tone: "ok", text: "Sent" },
  failed: { tone: "danger", text: "Failed" },
  not_configured: { tone: "warning", text: "Email not set up" },
};

type Entry = { at: string; key: string; node: React.ReactNode };

export function MeetingSheet({
  id,
  hostName,
  meetingUrl,
  timezone,
  now,
  onClose,
}: {
  id: string | null;
  hostName: string;
  meetingUrl: string | null;
  timezone: string;
  now: number;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={id !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent className="bg-gd-panel gap-0 overflow-y-auto p-0 text-[13px] data-[side=right]:w-full data-[side=right]:sm:max-w-[680px]">
        {id ? (
          <SheetBody
            key={id}
            id={id}
            hostName={hostName}
            meetingUrl={meetingUrl}
            timezone={timezone}
            now={now}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function SheetBody({
  id,
  hostName,
  meetingUrl,
  timezone,
  now,
}: {
  id: string;
  hostName: string;
  meetingUrl: string | null;
  timezone: string;
  now: number;
}) {
  const [meeting, setMeeting] = useState<MeetingDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [moving, setMoving] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const load = useCallback(async () => {
    try {
      const next = await loadMeeting(id);
      if (!next) return setMissing(true);
      setMeeting(next);
      setNote(next.hostNote ?? "");
    } catch {
      setMissing(true);
    }
  }, [id]);

  useEffect(() => {
    let current = true;
    loadMeeting(id)
      .then((next) => {
        if (!current) return;
        if (!next) return setMissing(true);
        setMeeting(next);
        setNote(next.hostNote ?? "");
      })
      .catch(() => {
        if (current) setMissing(true);
      });
    return () => {
      current = false;
    };
  }, [id]);

  function run(action: () => Promise<ActionResult>, after?: () => void) {
    startTransition(async () => {
      try {
        const result = await action();
        (result.ok ? toast.success : toast.error)(result.message);
        if (result.ok) {
          after?.();
          await load();
        }
      } catch {
        toast.error("That did not go through. Please try again.");
      }
    });
  }

  if (missing || !meeting) {
    return (
      <div className="p-6">
        <SheetTitle className="text-[17px] font-semibold">
          {missing ? "This meeting could not be loaded" : "Meeting"}
        </SheetTitle>
        <SheetDescription className="sr-only">Meeting details</SheetDescription>
        {missing ? null : (
          <div className="mt-5 space-y-3">
            <Skeleton className="h-24 rounded-[16px]" />
            <Skeleton className="h-9 w-64 rounded-lg md:h-8" />
            <Skeleton className="h-48 rounded-[16px]" />
          </div>
        )}
      </div>
    );
  }

  const phase = phaseOf(meeting, now);

  if (moving) {
    return (
      <MovePanel
        meeting={meeting}
        timezone={timezone}
        pending={pending}
        onBack={() => setMoving(false)}
        onMove={(startsAt, why) =>
          run(
            () => rescheduleMeeting({ id, startsAt, reason: why }),
            () => setMoving(false),
          )
        }
      />
    );
  }

  const entries: Entry[] = [
    ...meeting.events.map((event, index) => ({
      at: event.createdAt,
      key: `event-${index}`,
      node: (
        <>
          <p className="font-medium">
            {EVENT_TEXT[event.kind]}
            <span className="font-normal text-black/55">
              {" "}
              by {event.actor === "guest" ? meeting.name : hostName}
            </span>
          </p>
          {event.kind === "moved" && event.fromStartsAt && event.toStartsAt ? (
            <p className="mt-0.5 text-black/60 tabular-nums">
              {formatShortDay(event.fromStartsAt, timezone)},{" "}
              {formatTime(event.fromStartsAt, timezone)} to{" "}
              {formatShortDay(event.toStartsAt, timezone)},{" "}
              {formatTime(event.toStartsAt, timezone)}
            </p>
          ) : null}
          {event.reason ? (
            <p className="mt-0.5 whitespace-pre-wrap text-black/60">
              {event.reason}
            </p>
          ) : null}
        </>
      ),
    })),
    ...meeting.emails.map((mail, index) => ({
      at: mail.createdAt,
      key: `mail-${index}`,
      node: (
        <>
          <p className="flex flex-wrap items-center gap-2 font-medium">
            {MAIL_TEXT[mail.kind]}
            <Pill tone={MAIL_STATUS[mail.status].tone}>
              {MAIL_STATUS[mail.status].text}
            </Pill>
          </p>
          <p className="mt-0.5 break-all text-black/60">
            {mail.recipients.join(", ")}
          </p>
          {mail.detail ? (
            <p className="mt-0.5 break-words text-red-800">{mail.detail}</p>
          ) : null}
        </>
      ),
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <div>
      <header className="border-b border-black/[0.07] px-5 py-5 pr-14 sm:px-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <SheetTitle className="font-display text-[22px] leading-tight font-semibold tracking-[-0.04em]">
            {meeting.name}
          </SheetTitle>
          <MeetingStatusPill meeting={meeting} now={now} />
        </div>
        <SheetDescription asChild>
          <a
            href={`mailto:${meeting.email}`}
            className="hover:text-gd-green-deep mt-1 inline-block text-[13px] break-all text-black/60 underline-offset-4 hover:underline"
          >
            {meeting.email}
          </a>
        </SheetDescription>
      </header>

      <div className="space-y-7 px-5 py-5 sm:px-6">
        <section className="grid gap-px overflow-hidden rounded-[16px] border border-black/[0.07] bg-black/[0.07] sm:grid-cols-2">
          {[
            { label: `${hostName}'s time`, zone: timezone },
            { label: "Their time", zone: meeting.timezone },
          ].map((side) => (
            <div key={side.label} className="bg-white p-4">
              <MonoLabel>{side.label}</MonoLabel>
              <p className="mt-2 text-[14px] font-semibold">
                {formatDay(meeting.startsAt, side.zone)}
              </p>
              <p className="mt-0.5 text-[14px] font-semibold tabular-nums">
                {formatRange(meeting, side.zone)}
              </p>
              <p className="mt-1 text-[12px] text-black/55">
                {zoneLabel(meeting.startsAt, side.zone)}
              </p>
            </div>
          ))}
        </section>

        {phase === "cancelled" ? (
          <p className="rounded-[14px] border border-red-700/20 bg-red-600/[0.055] px-4 py-3 text-red-800">
            Cancelled by{" "}
            {meeting.cancelledBy === "guest" ? meeting.name : hostName}
            {meeting.cancelReason ? `: ${meeting.cancelReason}` : ""}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {meetingUrl && phase !== "past" ? (
              <Button asChild variant="admin-cta" size="admin">
                <a href={meetingUrl} target="_blank" rel="noreferrer">
                  <Video />
                  <span>Join</span>
                </a>
              </Button>
            ) : null}
            {phase === "upcoming" ? (
              <>
                <Button
                  type="button"
                  variant="admin-secondary"
                  size="admin"
                  disabled={pending}
                  onClick={() => setMoving(true)}
                >
                  <CalendarClock />
                  Reschedule
                </Button>
                <Button
                  type="button"
                  variant="admin-secondary"
                  size="admin"
                  disabled={pending}
                  onClick={() => run(() => sendReminderNow(id))}
                >
                  <BellRing />
                  Send reminder now
                </Button>
                <Button
                  type="button"
                  variant="admin-secondary"
                  size="admin"
                  disabled={pending}
                  onClick={() => setCancelling(true)}
                  className="hover:border-red-700/40 hover:text-red-700"
                >
                  <CalendarX2 />
                  Cancel meeting
                </Button>
              </>
            ) : null}
            {phase === "past" ? (
              <Button
                type="button"
                variant="admin-secondary"
                size="admin"
                disabled={pending}
                onClick={() =>
                  run(() => markNoShow(id, meeting.status !== "no_show"))
                }
              >
                {meeting.status === "no_show" ? (
                  <UserRoundCheck />
                ) : (
                  <UserRoundX />
                )}
                {meeting.status === "no_show"
                  ? "They did show up"
                  : "Mark as no show"}
              </Button>
            ) : null}
          </div>
        )}

        {meeting.answers.length ? (
          <section>
            <h3 className="text-[14px] font-semibold">Their answers</h3>
            <dl className="mt-3 divide-y divide-black/[0.06] rounded-[16px] border border-black/[0.07] bg-white">
              {meeting.answers.map((answer) => (
                <div key={answer.id} className="px-4 py-3">
                  <dt className="text-[12px] text-black/55">{answer.label}</dt>
                  <dd className="mt-0.5 text-[13.5px] leading-6 break-words whitespace-pre-wrap">
                    {answer.value}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}

        <section>
          <Field label="Private note" htmlFor="meeting-note">
            <Textarea
              id="meeting-note"
              variant="admin"
              rows={3}
              maxLength={4000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className="resize-y leading-6"
            />
          </Field>
          {note !== (meeting.hostNote ?? "") ? (
            <Button
              type="button"
              variant="admin-secondary"
              size="admin-sm"
              disabled={pending}
              onClick={() => run(() => saveNote(id, note))}
              className="mt-2"
            >
              Save note
            </Button>
          ) : null}
        </section>

        <section>
          <h3 className="text-[14px] font-semibold">History</h3>
          <ol className="mt-3 space-y-4 border-l border-black/10 pl-4">
            {entries.map((entry) => (
              <li key={entry.key} className="relative">
                <span className="bg-gd-green absolute top-1.5 -left-[19.5px] size-[6px] rounded-full" />
                {entry.node}
                <p className="mt-0.5 text-[11.5px] text-black/50 tabular-nums">
                  {formatShortDay(entry.at, timezone)},{" "}
                  {formatTime(entry.at, timezone)}
                </p>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <Modal
        open={cancelling}
        title={`Cancel the meeting with ${meeting.name}?`}
        description={`${formatShortDay(meeting.startsAt, timezone)}, ${formatRange(meeting, timezone)}`}
        onClose={() => setCancelling(false)}
      >
        <Field label={`Message to ${meeting.name} (optional)`} htmlFor="why">
          <Textarea
            id="why"
            variant="admin"
            rows={3}
            maxLength={1000}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className="resize-none leading-6"
          />
        </Field>
        <div className="mt-5 flex justify-end gap-2">
          <Button
            type="button"
            variant="admin-secondary"
            size="admin"
            onClick={() => setCancelling(false)}
          >
            Keep it
          </Button>
          <Button
            type="button"
            variant="admin-danger"
            size="admin"
            disabled={pending}
            onClick={() =>
              run(
                () => cancelMeetingAsHost({ id, reason }),
                () => setCancelling(false),
              )
            }
          >
            {pending ? <Loader2 className="animate-spin" /> : null}
            Cancel and email them
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function MovePanel({
  meeting,
  timezone,
  pending,
  onBack,
  onMove,
}: {
  meeting: MeetingDetail;
  timezone: string;
  pending: boolean;
  onBack: () => void;
  onMove: (startsAt: string, reason: string) => void;
}) {
  const [slots, setSlots] = useState<string[] | null>(null);
  const [zone, setZone] = useState(timezone);
  const [slot, setSlot] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  useEffect(() => {
    let current = true;
    loadSlots(meeting.token)
      .then((next) => {
        if (current) setSlots(next.filter((item) => item !== meeting.startsAt));
      })
      .catch(() => {
        if (current) setSlots([]);
      });
    return () => {
      current = false;
    };
  }, [meeting.token, meeting.startsAt]);

  return (
    <div className="px-5 py-5 sm:px-6">
      <Button
        type="button"
        variant="admin-ghost"
        size="admin-sm"
        onClick={onBack}
        className="-ml-2.5"
      >
        <ArrowLeft />
        Back
      </Button>
      <SheetTitle className="font-display mt-3 text-[22px] leading-tight font-semibold tracking-[-0.04em]">
        Move the meeting with {meeting.name}
      </SheetTitle>
      <SheetDescription className="mt-1 mb-6 text-[13px] text-black/60 tabular-nums">
        Now: {formatShortDay(meeting.startsAt, zone)},{" "}
        {formatRange(meeting, zone)}
      </SheetDescription>

      {slots ? (
        <SlotPicker
          slots={slots}
          timezone={zone}
          onTimezone={setZone}
          value={slot}
          onChange={setSlot}
        />
      ) : (
        <Skeleton className="h-80 rounded-[16px]" />
      )}

      <div className="mt-6 border-t border-black/[0.07] pt-5">
        <Field
          label={`Message to ${meeting.name} (optional)`}
          htmlFor="move-reason"
        >
          <Input
            id="move-reason"
            variant="admin"
            maxLength={1000}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className="h-10 md:h-8"
          />
        </Field>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[13px] font-medium tabular-nums">
            {slot ? (
              <>
                {formatShortDay(slot, zone)}, {formatTime(slot, zone)}
                <span className="font-normal text-black/55">
                  {" "}
                  ({formatShortDay(slot, meeting.timezone)},{" "}
                  {formatTime(slot, meeting.timezone)} for them)
                </span>
              </>
            ) : null}
          </p>
          <Button
            type="button"
            variant="admin-cta"
            size="admin-lg"
            data-button-fill
            disabled={!slot || pending}
            onClick={() => slot && onMove(slot, reason)}
          >
            {pending ? <Loader2 className="animate-spin" /> : null}
            <span>Move and email them</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
