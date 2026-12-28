"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CalendarX2, Pencil, Plus, Video } from "lucide-react";
import { toast } from "sonner";

import {
  cancelMeeting,
  saveMeeting,
} from "@/app/(admin)/tasks/projects/[id]/meeting-actions";
import {
  Choose,
  ConfirmDialog,
  DatePicker,
  FormDialog,
  FormField,
  TimePicker,
} from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import type { ProjectSide } from "@/data/project-clients";
import {
  clockOf,
  dayKey,
  formatRange,
  formatShortDay,
  formatTime,
  zoneCity,
  zonedToUtc,
} from "@/lib/booking/schedule";
import {
  MEETING_LENGTHS,
  TEAM_ZONE,
  type ClientMeeting,
} from "@/lib/clients/meeting";
import type { WorkPerson } from "@/lib/work/tasks";

const MINUTE = 60_000;

export type ProjectMeetings = {
  list: ClientMeeting[];
  guests: ProjectSide["clients"];
  people: WorkPerson[];
  me: string;
  today: string;
};

export function MeetingDialog({
  projectId,
  meetings,
  open,
  onClose,
}: {
  projectId: string;
  meetings: ProjectMeetings;
  open: boolean;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState<ClientMeeting | "new" | null>(null);
  const form = editing ?? (meetings.list.length ? null : "new");
  const back = () =>
    editing && meetings.list.length ? setEditing(null) : close();

  function close() {
    setEditing(null);
    onClose();
  }

  return (
    <FormDialog
      open={open}
      onClose={close}
      title={
        form === "new"
          ? "New meeting with the client"
          : form
            ? "Change the meeting"
            : "Meetings with the client"
      }
    >
      {form ? (
        <MeetingForm
          key={form === "new" ? "new" : form.id}
          projectId={projectId}
          meetings={meetings}
          meeting={form === "new" ? null : form}
          onBack={back}
          onSaved={close}
        />
      ) : (
        <Booked
          projectId={projectId}
          list={meetings.list}
          onEdit={setEditing}
        />
      )}
    </FormDialog>
  );
}

function Booked({
  projectId,
  list,
  onEdit,
}: {
  projectId: string;
  list: ClientMeeting[];
  onEdit: (meeting: ClientMeeting | "new") => void;
}) {
  const router = useRouter();
  const [leaving, setLeaving] = useState<ClientMeeting | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  const [busy, start] = useTransition();

  const cancel = (meeting: ClientMeeting) =>
    start(async () => {
      const result = await cancelMeeting(projectId, meeting.id).catch(
        () => null,
      );
      if (!result?.ok) {
        toast.error(
          result?.error ?? "The meeting was not cancelled. Try again.",
        );
        return;
      }
      setGone((now) => [...now, meeting.id]);
      setLeaving(null);
      toast.success("Meeting cancelled");
      router.refresh();
    });

  return (
    <>
      <ul className="divide-y divide-black/[0.06]">
        {list
          .filter((meeting) => !gone.includes(meeting.id))
          .map((meeting) => (
            <li key={meeting.id} className="flex items-center gap-2 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium tabular-nums">
                  {formatShortDay(meeting.startsAt, TEAM_ZONE)},{" "}
                  {formatRange(meeting, TEAM_ZONE)}
                </p>
                <p className="text-muted-foreground truncate text-[13px]">
                  With {meeting.hostName}
                  {meeting.title ? `, ${meeting.title}` : ""}
                </p>
              </div>
              {meeting.link ? (
                <Button
                  asChild
                  variant="outline"
                  size="icon"
                  className="size-10 md:size-8"
                >
                  <a
                    href={meeting.link}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Join the meeting"
                    title="Join"
                  >
                    <Video />
                  </a>
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Change the meeting"
                title="Change"
                className="size-10 md:size-8"
                onClick={() => onEdit(meeting)}
              >
                <Pencil />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Cancel the meeting"
                title="Cancel meeting"
                className="hover:bg-destructive/10 hover:text-destructive size-10 md:size-8"
                onClick={() => setLeaving(meeting)}
              >
                <CalendarX2 />
              </Button>
            </li>
          ))}
      </ul>
      <DialogFooter>
        <Button type="button" size="lg" onClick={() => onEdit("new")}>
          <Plus />
          New meeting
        </Button>
      </DialogFooter>
      <ConfirmDialog
        open={leaving !== null}
        onClose={() => setLeaving(null)}
        question="Cancel this meeting?"
        note="The client is told right away."
        confirm="Cancel meeting"
        cancel="Keep it"
        pending={busy}
        onConfirm={() => (leaving ? cancel(leaving) : null)}
      />
    </>
  );
}

function MeetingForm({
  projectId,
  meetings: { guests, people, me, today },
  meeting,
  onBack,
  onSaved,
}: {
  projectId: string;
  meetings: ProjectMeetings;
  meeting: ClientMeeting | null;
  onBack: () => void;
  onSaved: () => void;
}) {
  const router = useRouter();
  const hosts = people.filter((person) => person.profileId);
  const [host, setHost] = useState(
    meeting?.hostId ??
      hosts.find((person) => person.profileId === me)?.profileId ??
      hosts[0]?.profileId ??
      "",
  );
  const [day, setDay] = useState(
    meeting ? dayKey(meeting.startsAt, TEAM_ZONE) : "",
  );
  const [clock, setClock] = useState(
    meeting ? clockOf(meeting.startsAt, TEAM_ZONE) : "14:00",
  );
  const [minutes, setMinutes] = useState(
    meeting
      ? Math.round(
          (Date.parse(meeting.endsAt) - Date.parse(meeting.startsAt)) / MINUTE,
        )
      : 30,
  );
  const [title, setTitle] = useState(meeting?.title ?? "");
  const [link, setLink] = useState(meeting?.link ?? "");
  const [note, setNote] = useState(meeting?.note ?? "");
  const [problem, setProblem] = useState("");
  const [saving, start] = useTransition();
  const startsAt = day ? zonedToUtc(day, clock, TEAM_ZONE) : null;
  const lengths = MEETING_LENGTHS.includes(minutes)
    ? MEETING_LENGTHS
    : [...MEETING_LENGTHS, minutes].sort((a, b) => a - b);

  const save = () =>
    start(async () => {
      if (!startsAt) return setProblem("Pick a day.");
      setProblem("");
      const from = startsAt.toISOString();
      const to = new Date(startsAt.getTime() + minutes * MINUTE).toISOString();
      const moved =
        !meeting ||
        Date.parse(meeting.startsAt) !== startsAt.getTime() ||
        Date.parse(meeting.endsAt) !== Date.parse(to) ||
        meeting.hostId !== host;
      const result = await saveMeeting(
        projectId,
        meeting?.id ?? null,
        { title, hostId: host, startsAt: from, endsAt: to, link, note },
        moved,
      ).catch(() => null);
      if (!result?.ok) {
        setProblem(result?.error ?? "The meeting was not saved. Try again.");
        return;
      }
      toast.success(meeting ? "Meeting changed" : "Meeting booked");
      onSaved();
      router.refresh();
    });

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!saving) save();
      }}
    >
      <FormField label="With">
        <Choose
          label="With"
          value={host}
          onChange={setHost}
          options={hosts.map((person) => ({
            value: person.profileId as string,
            label: person.name,
          }))}
        />
      </FormField>
      <div className="grid gap-3 sm:grid-cols-3">
        <FormField label="Day">
          <DatePicker label="Day" value={day} onChange={setDay} from={today} />
        </FormField>
        <FormField label="Time">
          <TimePicker label="Time" value={clock} onChange={setClock} />
        </FormField>
        <FormField label="Length">
          <Choose
            label="Length"
            value={String(minutes)}
            onChange={(next) => setMinutes(Number(next))}
            options={lengths.map((item) => ({
              value: String(item),
              label: `${item} minutes`,
            }))}
          />
        </FormField>
      </div>
      {startsAt ? (
        <ul className="bg-muted text-muted-foreground space-y-0.5 rounded-xl px-3.5 py-2.5 text-[13px] tabular-nums">
          {guests.map((guest) => (
            <li key={guest.name}>
              {guest.timezone
                ? `${guest.name}: ${formatShortDay(startsAt, guest.timezone)}, ${formatTime(startsAt, guest.timezone)} in ${zoneCity(guest.timezone)}`
                : `${guest.name}: time zone not known until they sign in, so they get Pakistan time`}
            </li>
          ))}
        </ul>
      ) : null}
      <FormField label="About" htmlFor="meeting-title">
        <Input
          id="meeting-title"
          autoComplete="off"
          maxLength={160}
          placeholder="Contract review"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="h-10 md:h-8"
        />
      </FormField>
      <FormField label="Link" htmlFor="meeting-link">
        <Input
          id="meeting-link"
          type="url"
          autoComplete="off"
          maxLength={1000}
          placeholder="Leave empty for a Google Meet link"
          value={link}
          onChange={(event) => setLink(event.target.value)}
          className="h-10 md:h-8"
        />
      </FormField>
      <FormField label="Note for the client" htmlFor="meeting-note">
        <Textarea
          id="meeting-note"
          rows={2}
          maxLength={2000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </FormField>
      {problem ? <Problem>{problem}</Problem> : null}
      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onBack}>
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={saving || !day || !host}>
          {saving ? <Spinner data-icon="inline-start" /> : null}
          {meeting ? "Save" : "Book meeting"}
        </Button>
      </DialogFooter>
    </form>
  );
}
