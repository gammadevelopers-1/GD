"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CalendarCheck, CalendarPlus, Copy, Send, Video } from "lucide-react";
import { toast } from "sonner";

import {
  cancelInterview,
  disconnectCalendar,
  interviewLink,
  inviteToInterview,
} from "@/app/(admin)/hiring/booking-actions";
import { CopyLink } from "@/components/admin/hiring/parts";
import {
  Choose,
  ConfirmButton,
  DatePicker,
  FormDialog,
  FormField,
  Pills,
} from "@/components/admin/sales/controls";
import { Panel, ToneBadge } from "@/components/admin/sales/parts";
import { FormEnd } from "@/components/admin/sales/person-form";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type {
  ApplicationRow,
  BookingRow,
  Scheduling,
} from "@/data/hiring";
import {
  addDays,
  dayKey,
  formatRange,
  formatShortDay,
} from "@/lib/booking/schedule";
import { INTERVIEW_LENGTHS, WEEKDAYS } from "@/lib/hiring/fields";

const ZONE = "Asia/Karachi";

// What coming back from Google means (?calendar=...).
const CONNECTED: Record<string, [ok: boolean, text: string]> = {
  connected: [true, "Your Google Calendar is connected."],
  refused: [false, "The calendar was not connected."],
  expired: [false, "That took too long. Press Connect again."],
  failed: [false, "Google did not finish the connection. Try again."],
  "no-key": [false, "The server is missing its encryption key."],
  "no-google": [false, "The server is missing its Google keys."],
};

function useConnectResult() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const result = params.get("calendar");
  useEffect(() => {
    const found = result ? CONNECTED[result] : null;
    if (!found) return;
    if (found[0]) toast.success(found[1]);
    else toast.error(found[1]);
    router.replace(path, { scroll: false });
  }, [result, router, path]);
}

// Half hours from 7 am to 11 pm, for the interview hours.
const CLOCKS = Array.from({ length: 33 }, (_, index) => {
  const minutes = 7 * 60 + index * 30;
  const value = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${minutes % 60 ? "30" : "00"}`;
  const hour = Math.floor(minutes / 60) % 12 || 12;
  const label = `${hour}:${minutes % 60 ? "30" : "00"} ${minutes >= 12 * 60 ? "PM" : "AM"}`;
  return { value, label };
});

const dayText = (value: string) =>
  new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const dateKeyText = (value: string) =>
  new Date(`${value}T12:00:00`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });

// An open invite or a booked interview: the ones still going.
export const activeBooking = (row: Pick<ApplicationRow, "bookings">) =>
  row.bookings.find((item) => item.status !== "cancelled") ?? null;

export function bookingWhen(item: BookingRow) {
  if (!item.startsAt || !item.endsAt) return "";
  return `${formatShortDay(item.startsAt, item.timezone)}, ${formatRange(
    { startsAt: item.startsAt, endsAt: item.endsAt },
    item.timezone,
  )}`;
}

// The small tag on an applicant's row.
export function BookingTag({ row }: { row: ApplicationRow }) {
  const item = activeBooking(row);
  if (!item) return null;
  return item.status === "booked" ? (
    <ToneBadge tone="ok">
      Interview {item.startsAt ? formatShortDay(item.startsAt, item.timezone) : ""}
    </ToneBadge>
  ) : (
    <ToneBadge tone="muted">Invite sent</ToneBadge>
  );
}

// The campaign page's scheduling panel: the person's own calendar, and
// inviting everyone shortlisted at once.
export function SchedulingPanel({
  scheduling,
  campaignId,
  back,
  applications,
}: {
  scheduling: Scheduling;
  campaignId: string;
  back: string;
  applications: ApplicationRow[];
}) {
  const { pending, save } = useSave();
  const [inviting, setInviting] = useState(false);
  useConnectResult();
  const mine = scheduling.myCalendar;
  const waiting = applications.filter(
    (row) => row.status === "shortlisted" && !activeBooking(row),
  );
  const connect = `/api/calendar/connect?from=${encodeURIComponent(back)}`;

  return (
    <Panel
      className="mb-6"
      title="Interview scheduling"
      action={
        scheduling.mayInvite && waiting.length ? (
          <Button type="button" size="lg" onClick={() => setInviting(true)}>
            <Send data-icon="inline-start" />
            Invite shortlisted ({waiting.length})
          </Button>
        ) : null
      }
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 text-[14px] leading-6">
          {mine && !mine.problem ? (
            <p>
              <CalendarCheck className="text-gd-green-ink mr-1.5 inline size-4 align-[-3px]" />
              Your calendar: <span className="font-medium">{mine.email}</span>
              {mine.source === "sales" ? (
                <span className="text-muted-foreground"> (the Sales calendar)</span>
              ) : null}
              . Candidates only see times you are free.
            </p>
          ) : mine?.problem ? (
            <p>
              Google signed your calendar out ({mine.email}). Connect it again
              so candidates can book you.
            </p>
          ) : (
            <p className="text-muted-foreground">
              Connect your Google Calendar to take interviews: candidates only
              see times you are free, and the Meet link is made for you.
            </p>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          {mine?.source === "own" && !mine.problem ? (
            <ConfirmButton
              variant="ghost"
              size="lg"
              pending={pending}
              question="Disconnect your calendar?"
              note="Interviews already booked stay on it. New candidates cannot book you until you connect again."
              confirm="Disconnect"
              onConfirm={() =>
                save(() => disconnectCalendar(), {
                  notice: "Calendar disconnected",
                  loud: true,
                })
              }
            >
              Disconnect
            </ConfirmButton>
          ) : null}
          {!mine || mine.problem ? (
            <Button asChild size="lg" variant={mine ? "default" : "outline"}>
              <a href={connect}>
                <CalendarPlus data-icon="inline-start" />
                Connect Google Calendar
              </a>
            </Button>
          ) : null}
        </div>
      </div>

      <InviteDialog
        open={inviting}
        onClose={() => setInviting(false)}
        campaignId={campaignId}
        people={waiting.map((row) => ({ id: row.id, name: row.fullName }))}
        scheduling={scheduling}
      />
    </Panel>
  );
}

export function InviteDialog({
  open,
  onClose,
  campaignId,
  people,
  scheduling,
}: {
  open: boolean;
  onClose: () => void;
  campaignId: string;
  people: { id: string; name: string }[];
  scheduling: Scheduling;
}) {
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={
        people.length === 1
          ? `Invite ${people[0].name} to an interview`
          : `Invite ${people.length} people to an interview`
      }
      note="Each gets an email with a private link and picks a time that is free on the interviewer's calendar."
      wide
    >
      {open ? (
        <InviteForm
          campaignId={campaignId}
          people={people}
          scheduling={scheduling}
          onDone={onClose}
        />
      ) : null}
    </FormDialog>
  );
}

function InviteForm({
  campaignId,
  people,
  scheduling,
  onDone,
}: {
  campaignId: string;
  people: { id: string; name: string }[];
  scheduling: Scheduling;
  onDone: () => void;
}) {
  const { pending, problem, save } = useSave();
  const today = dayKey(new Date(), ZONE);
  const ready = scheduling.interviewers.filter((item) => item.calendarEmail);
  const first =
    ready.find((item) => item.isMe) ?? ready[0] ?? scheduling.interviewers[0];
  const [form, setForm] = useState({
    interviewerId: first?.id ?? "",
    duration: "30",
    fromDate: addDays(today, 1),
    toDate: addDays(today, 7),
    weekdays: ["1", "2", "3", "4", "5", "6"],
    dayFrom: "11:00",
    dayTo: "17:00",
    message: "",
  });
  const [handover, setHandover] = useState<string | null>(null);
  const set = (part: Partial<typeof form>) =>
    setForm((was) => ({ ...was, ...part }));
  const chosen = scheduling.interviewers.find(
    (item) => item.id === form.interviewerId,
  );

  if (handover)
    return (
      <div className="space-y-4">
        <p className="text-[14px] leading-6">
          The invite is made, but the email did not go. Send this link to them
          yourself: they pick a time from it.
        </p>
        <p className="bg-muted rounded-lg px-3 py-2 text-[13px] break-all select-all">
          {handover}
        </p>
        <div className="flex justify-end gap-2">
          <CopyLink link={handover} />
          <Button type="button" size="lg" onClick={onDone}>
            Done
          </Button>
        </div>
      </div>
    );

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save(
          () =>
            inviteToInterview({
              campaignId,
              applicationIds: people.map((person) => person.id),
              interviewerId: form.interviewerId,
              durationMinutes: Number(form.duration),
              fromDate: form.fromDate,
              toDate: form.toDate,
              weekdays: form.weekdays.map(Number),
              dayFrom: form.dayFrom,
              dayTo: form.dayTo,
              timezone: ZONE,
              message: form.message,
            }),
          {
            done: (data) => {
              if (data.emailed) toast.success(data.message);
              else toast.warning(data.message);
              if (data.link) setHandover(data.link);
              else onDone();
            },
          },
        );
      }}
    >
      <FormField label="Interviewer" htmlFor="invite-interviewer">
        <Choose
          id="invite-interviewer"
          label="Interviewer"
          value={form.interviewerId}
          onChange={(value) => set({ interviewerId: value })}
          options={scheduling.interviewers.map((item) => ({
            value: item.id,
            label: `${item.isMe ? `${item.name} (you)` : item.name}${
              item.calendarEmail ? "" : ": no calendar connected yet"
            }`,
          }))}
        />
      </FormField>
      {chosen && !chosen.calendarEmail ? (
        <p className="text-muted-foreground text-[13px] leading-5">
          {chosen.isMe
            ? "Connect your Google Calendar first (on the campaign page), so there are free times to offer."
            : `${chosen.name} has to connect a Google Calendar first, from their Hiring page.`}
        </p>
      ) : null}

      <FormField label="How long">
        <Pills
          label="How long"
          value={form.duration}
          onChange={(value) => set({ duration: value })}
          options={INTERVIEW_LENGTHS.map((minutes) => ({
            value: String(minutes),
            label: `${minutes} min`,
          }))}
        />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="From">
          <DatePicker
            label="First day"
            value={form.fromDate}
            from={today}
            onChange={(value) =>
              set({
                fromDate: value,
                toDate: form.toDate < value ? addDays(value, 6) : form.toDate,
              })
            }
          />
        </FormField>
        <FormField label="To">
          <DatePicker
            label="Last day"
            value={form.toDate}
            from={form.fromDate}
            to={addDays(form.fromDate, 31)}
            onChange={(value) => set({ toDate: value })}
          />
        </FormField>
      </div>

      <FormField label="On these days">
        <Pills
          many
          label="On these days"
          value={form.weekdays}
          onChange={(value) => set({ weekdays: value })}
          options={WEEKDAYS.map((item) => ({ ...item }))}
        />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="From (Pakistan time)" htmlFor="invite-from">
          <Choose
            id="invite-from"
            label="Hours start"
            value={form.dayFrom}
            onChange={(value) => set({ dayFrom: value })}
            options={CLOCKS.slice(0, -1)}
          />
        </FormField>
        <FormField label="Until" htmlFor="invite-to">
          <Choose
            id="invite-to"
            label="Hours end"
            value={form.dayTo}
            onChange={(value) => set({ dayTo: value })}
            options={CLOCKS.slice(1)}
          />
        </FormField>
      </div>

      <FormField label="A line in the email (optional)" htmlFor="invite-message">
        <Textarea
          id="invite-message"
          rows={3}
          maxLength={2000}
          value={form.message}
          onChange={(event) => set({ message: event.target.value })}
          placeholder="For example: We liked your portfolio and would like to hear more about your work."
        />
      </FormField>

      <FormEnd
        pending={pending}
        disabled={!chosen?.calendarEmail || !form.weekdays.length}
        label={people.length === 1 ? "Send invite" : `Send ${people.length} invites`}
        problem={problem?.message}
        onCancel={onDone}
      />
    </form>
  );
}

// On an applicant: their invites and booked interviews.
export function BookingSection({
  row,
  campaignId,
  scheduling,
}: {
  row: ApplicationRow;
  campaignId: string;
  scheduling: Scheduling | null;
}) {
  const [inviting, setInviting] = useState(false);
  const may = Boolean(scheduling?.mayInvite);
  const active = row.bookings.filter((item) => item.status !== "cancelled");
  const lastCancelled = active.length
    ? null
    : (row.bookings.find((item) => item.status === "cancelled") ?? null);
  if (!may && !active.length && !lastCancelled) return null;

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-semibold">Interview time</h3>
        {may ? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => setInviting(true)}
          >
            <Send data-icon="inline-start" />
            {active.length ? "Invite again" : "Invite to interview"}
          </Button>
        ) : null}
      </div>
      {active.map((item) => (
        <BookingCard key={item.id} item={item} may={may} />
      ))}
      {lastCancelled ? (
        <p className="text-muted-foreground text-[13px]">
          {lastCancelled.cancelledBy === "candidate"
            ? "They cancelled their interview"
            : "The interview was cancelled"}
          {lastCancelled.startsAt ? ` (${bookingWhen(lastCancelled)})` : ""}.
        </p>
      ) : !active.length ? (
        <p className="text-muted-foreground text-[13px]">
          No interview yet. Invite them and they pick a time that suits the
          interviewer&apos;s calendar.
        </p>
      ) : null}
      {scheduling ? (
        <InviteDialog
          open={inviting}
          onClose={() => setInviting(false)}
          campaignId={campaignId}
          people={[{ id: row.id, name: row.fullName }]}
          scheduling={scheduling}
        />
      ) : null}
    </section>
  );
}

function BookingCard({ item, may }: { item: BookingRow; may: boolean }) {
  const { pending, save } = useSave();
  const booked = item.status === "booked";
  return (
    <div className="border-border rounded-xl border px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[14px] font-medium">
            {booked
              ? bookingWhen(item)
              : `Invite sent ${dayText(item.createdAt)}: waiting for a time`}
          </p>
          <p className="text-muted-foreground text-[13px] leading-5">
            {item.durationMinutes} min with {item.interviewerName}
            {booked
              ? ""
              : `, between ${dateKeyText(item.fromDate)} and ${dateKeyText(item.toDate)}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {booked && item.meetUrl ? (
            <Button asChild size="lg">
              <a href={item.meetUrl} target="_blank" rel="noopener noreferrer">
                <Video data-icon="inline-start" />
                Join Meet
              </a>
            </Button>
          ) : null}
          {may ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={pending}
                onClick={() =>
                  save(() => interviewLink(item.id), {
                    loud: true,
                    done: async (link) => {
                      try {
                        await navigator.clipboard.writeText(link);
                        toast.success(
                          "Their link is copied. They can pick or change the time with it.",
                        );
                      } catch {
                        toast.message(link);
                      }
                    },
                  })
                }
              >
                <Copy data-icon="inline-start" />
                Copy their link
              </Button>
              <ConfirmButton
                variant="ghost"
                size="lg"
                pending={pending}
                question={booked ? "Cancel this interview?" : "Cancel this invite?"}
                note={
                  booked
                    ? "It comes off the calendar and they get an email saying it is cancelled."
                    : "Their link stops working and they get an email saying so."
                }
                confirm={booked ? "Cancel interview" : "Cancel invite"}
                onConfirm={() =>
                  save(() => cancelInterview(item.id), {
                    notice: "Cancelled",
                    loud: true,
                  })
                }
              >
                Cancel
              </ConfirmButton>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
