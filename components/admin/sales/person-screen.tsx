"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  CalendarPlus,
  ExternalLink,
  ListPlus,
  MessageSquarePlus,
  NotebookPen,
  Paperclip,
  Pencil,
  Trash2,
  Video,
} from "lucide-react";

import {
  addNote,
  logMessage,
  removePerson,
  setLeadOwner,
  setTemperature,
} from "@/app/(admin)/sales/actions";
import { ConfirmAction, Modal } from "@/components/admin/projects/modal";
import { FileForm, FileList } from "@/components/admin/sales/files";
import {
  Crumbs,
  Fact,
  Nothing,
  OutLink,
  Panel,
} from "@/components/admin/sales/parts";
import { TextField } from "@/components/admin/sales/person-fields";
import { FormEnd, PersonForm } from "@/components/admin/sales/person-form";
import { DateField } from "@/components/admin/sales/stage-dialog";
import {
  AddStepButton,
  StepForm,
  StepList,
} from "@/components/admin/sales/steps";
import { Timeline } from "@/components/admin/sales/timeline";
import { useMoveLead } from "@/components/admin/sales/use-move-lead";
import { useSave } from "@/components/admin/sales/use-save";
import { FormSelect } from "@/components/common/form-select";
import { Pill } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import { TONE_SOFT } from "@/lib/admin-ui";
import { formatShortDay, formatTime } from "@/lib/booking/schedule";
import {
  roleAtCompany,
  roleText,
  STAGE_LABEL,
  STAGES,
  TEMPERATURE_LABEL,
  TEMPERATURE_TONE,
  TEMPERATURES,
  type Stage,
} from "@/lib/sales/stages";
import { money, shortDay } from "@/lib/sales/status";
import type { Call, Person, PersonPage, SalesOptions } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

type Open = "note" | "step" | "file" | "message" | "edit" | null;

const PILL_SELECT =
  "h-8! w-auto gap-1.5 rounded-full border-black/10 bg-white px-3 text-[12.5px]! font-medium!";

export function PersonScreen({
  page,
  options,
  viewerId,
  now,
  canRemove,
}: {
  page: PersonPage;
  options: SalesOptions;
  viewerId: string;
  now: number;
  canRemove: boolean;
}) {
  const { person, meetings, steps, files, events } = page;
  const { settings, today, team } = options;
  const { timezone } = settings;
  const router = useRouter();
  const [open, setOpen] = useState<Open>(null);
  const { move, moving, dialog } = useMoveLead(today);
  const { pending: saving, save } = useSave();
  const pending = saving || moving;
  const close = () => setOpen(null);

  const next = meetings
    .filter(
      (call) =>
        call.status === "booked" && new Date(call.endsAt).getTime() > now,
    )
    .at(-1);
  const others = meetings.filter((call) => call !== next);
  const lastCall = meetings.find((call) => call.status === "done");

  return (
    <div className="mx-auto max-w-[1400px]">
      <Crumbs
        items={[
          { label: "Sales", href: "/sales" },
          { label: "Campaigns", href: "/sales/campaigns" },
          ...(person.campaignId
            ? [
                {
                  label: person.campaign || "Untitled campaign",
                  href: `/sales/campaigns/${person.campaignId}`,
                },
              ]
            : []),
          { label: person.fullName || "No name" },
        ]}
      />

      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="font-display text-[1.75rem] leading-[1.05] font-semibold tracking-[-0.05em] break-words text-[#14171a] sm:text-[2rem]">
            {person.fullName || "No name"}
          </h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-black/60">
            {roleAtCompany(person) ? (
              <>
                <span>{roleAtCompany(person)}</span>
                <span>·</span>
              </>
            ) : null}
            {person.linkedinUrl ? (
              <OutLink href={person.linkedinUrl}>LinkedIn profile</OutLink>
            ) : (
              <span>No LinkedIn link</span>
            )}
            {person.chatUrl ? (
              <>
                <span>·</span>
                <OutLink href={person.chatUrl}>LinkedIn chat</OutLink>
              </>
            ) : null}
            <span>·</span>
            <span>Host: {settings.host}</span>
          </p>
        </div>

        <div
          className={cn(
            "flex flex-wrap items-center gap-2",
            pending && "opacity-60",
          )}
        >
          <FormSelect
            ariaLabel="Stage"
            value={person.stage}
            disabled={pending}
            onValueChange={(value) => move(person, value as Stage)}
            triggerClassName={PILL_SELECT}
            options={STAGES.map((stage) => ({
              value: stage,
              label: `Stage: ${STAGE_LABEL[stage]}`,
            }))}
          />
          <FormSelect
            ariaLabel="Temperature"
            value={person.temperature}
            disabled={pending}
            onValueChange={(value) =>
              save(() => setTemperature(person.id, value), {
                notice: `Marked ${value}`,
                loud: true,
              })
            }
            triggerClassName={cn(
              PILL_SELECT,
              TONE_SOFT[TEMPERATURE_TONE[person.temperature]],
            )}
            options={TEMPERATURES.map((value) => ({
              value,
              label: TEMPERATURE_LABEL[value],
            }))}
          />
          <FormSelect
            ariaLabel="Owner"
            value={person.ownerId ?? ""}
            disabled={pending}
            onValueChange={(value) =>
              value &&
              save(() => setLeadOwner(person.id, value), {
                notice: "Owner changed",
                loud: true,
              })
            }
            triggerClassName={PILL_SELECT}
            options={[
              ...(person.ownerId ? [] : [{ value: "", label: "No owner" }]),
              ...team.map((member) => ({
                value: member.id,
                label: `Owner: ${member.name}`,
              })),
            ]}
          />
        </div>
      </div>

      <div className="mt-5 mb-5 flex flex-wrap gap-2">
        {next ? (
          <Button asChild variant="admin-cta" size="admin" data-button-fill>
            <Link href={`/sales/meetings/${next.id}`}>
              <CalendarPlus className="size-4" />
              <span className="button-fill-fx__label">Open the call</span>
            </Link>
          </Button>
        ) : (
          <Button asChild variant="admin-cta" size="admin" data-button-fill>
            <Link href={`/sales/calendar?person=${person.id}`}>
              <CalendarPlus className="size-4" />
              <span className="button-fill-fx__label">Book a call</span>
            </Link>
          </Button>
        )}
        {(
          [
            ["note", "Add note", NotebookPen],
            ["step", "Add next step", ListPlus],
            ["file", "Upload file", Paperclip],
            ["message", "Log message", MessageSquarePlus],
          ] as const
        ).map(([key, label, Icon]) => (
          <Button
            key={key}
            type="button"
            variant="admin-secondary"
            size="admin"
            onClick={() => setOpen(key)}
            className="px-3.5 text-[13px]! font-medium!"
          >
            <Icon className="size-3.5" />
            {label}
          </Button>
        ))}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1fr)]">
        <Panel
          title="Who and why"
          action={
            <Button
              type="button"
              variant="admin-ghost"
              size="admin-xs"
              onClick={() => setOpen("edit")}
              className="text-xs! font-medium!"
            >
              <Pencil className="size-3.5" />
              Edit
            </Button>
          }
        >
          {person.missing ? (
            <p className="mb-4 rounded-xl border border-amber-700/25 bg-amber-500/10 px-3 py-2 text-[12.5px] leading-5 text-amber-900">
              Needed before a call can be booked: {person.missing}.
            </p>
          ) : null}
          <WhoAndWhy person={person} />
        </Panel>

        <div className="space-y-4">
          <Panel title="Calls and notes">
            <div className="space-y-3">
              {next ? (
                <CallRow call={next} timezone={timezone} now={now} next />
              ) : null}
              {others.map((call) => (
                <CallRow
                  key={call.id}
                  call={call}
                  timezone={timezone}
                  now={now}
                />
              ))}
              {meetings.length ? null : <Nothing>No calls yet.</Nothing>}
            </div>
          </Panel>
          <Panel title="Timeline">
            <Timeline events={events} timezone={timezone} />
          </Panel>
        </div>

        <div className="space-y-4 lg:col-span-2 xl:col-span-1">
          <Panel
            title="Next steps"
            action={<AddStepButton onClick={() => setOpen("step")} />}
          >
            <StepList
              steps={steps}
              today={today}
              team={team}
              empty="No next steps yet."
            />
          </Panel>
          <Panel
            title="Files"
            action={
              <AddStepButton
                onClick={() => setOpen("file")}
                label="Upload or link"
              />
            }
          >
            <FileList files={files} />
          </Panel>
          {canRemove ? (
            <ConfirmAction
              label={
                <>
                  <Trash2 className="size-3.5" />
                  Remove from Sales
                </>
              }
              confirmLabel="Remove"
              question={`Remove ${person.fullName}? The page, notes and files disappear from Sales. Adding the same LinkedIn profile later brings them back.`}
              pending={pending}
              className="focus-visible:ring-gd-green/40 h-8 gap-1.5 rounded-lg px-2.5 text-xs! font-medium! text-black/50 hover:bg-red-50 hover:text-red-700 focus-visible:ring-2"
              onConfirm={() =>
                save(() => removePerson(person.id), {
                  notice: "Removed",
                  loud: true,
                  done: () =>
                    router.push(
                      person.campaignId
                        ? `/sales/campaigns/${person.campaignId}`
                        : "/sales/campaigns",
                    ),
                })
              }
            />
          ) : null}
        </div>
      </div>

      {dialog}
      <Modal open={open === "note"} onClose={close} title="Add note">
        <NoteForm personId={person.id} onDone={close} />
      </Modal>
      <Modal open={open === "step"} onClose={close} title="Add next step">
        <StepForm
          personId={person.id}
          meetingId={lastCall?.id ?? null}
          team={team}
          today={today}
          defaultWho={viewerId}
          onDone={close}
        />
      </Modal>
      <Modal open={open === "file"} onClose={close} title="Add files" size="lg">
        <FileForm
          personId={person.id}
          meetingId={null}
          first={lastCall ? "sent" : "received"}
          onDone={close}
        />
      </Modal>
      <Modal open={open === "message"} onClose={close} title="Log message">
        <MessageForm person={person} today={today} onDone={close} />
      </Modal>
      <Modal
        open={open === "edit"}
        onClose={close}
        title={`Edit ${person.fullName}`}
        size="lg"
      >
        <PersonForm
          person={person}
          options={options}
          onDone={close}
          onCancel={close}
        />
      </Modal>
    </div>
  );
}

function WhoAndWhy({ person }: { person: Person }) {
  const won =
    person.stage === "won" && person.wonValue
      ? `${person.wonService}, ${money(person.wonValue, person.wonCurrency)}`
      : null;
  const facts: [string, React.ReactNode][] = [
    ["Role", roleText(person)],
    ["Company", person.company],
    [
      "LinkedIn profile",
      person.linkedinUrl ? (
        <OutLink key="linkedin" href={person.linkedinUrl}>
          {person.linkedinUrl.replace(/^https:\/\/(www\.)?/, "")}
        </OutLink>
      ) : null,
    ],
    ["Background", person.background],
    ["Why they are coming", person.reason],
    ["What they replied", person.replySummary],
    ["What we offered", person.offered],
    ["Email", person.email],
    ["Phone", person.phone],
    ["Location", person.location],
    [
      "Found through",
      [person.profile, person.campaign].filter(Boolean).join(", "),
    ],
    [
      "Proposal",
      person.proposalUrl ? (
        <OutLink key="proposal" href={person.proposalUrl}>
          Open the proposal
        </OutLink>
      ) : null,
    ],
    ["Won", won],
    ["Lost because", person.lostReason],
    ["Revisit on", person.revisitOn ? shortDay(person.revisitOn) : null],
  ];
  return (
    <dl className="space-y-4">
      {facts
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <Fact key={label} label={label}>
            {value}
          </Fact>
        ))}
    </dl>
  );
}

const CALL_PILL = {
  booked: { tone: "info", label: "Booked" },
  done: { tone: "ok", label: "Finished" },
  no_show: { tone: "warning", label: "No show" },
  cancelled: { tone: "muted", label: "Cancelled" },
} as const;

function CallRow({
  call,
  timezone,
  now,
  next,
}: {
  call: Call;
  timezone: string;
  now: number;
  next?: boolean;
}) {
  const due =
    call.status === "booked" && new Date(call.endsAt).getTime() <= now;
  const pill = CALL_PILL[call.status];
  return (
    <div className="rounded-xl border border-black/[0.07] bg-white p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={`/sales/meetings/${call.id}`}
          className="focus-visible:ring-gd-green/40 rounded text-[13px] font-semibold tabular-nums underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
        >
          {formatShortDay(call.startsAt, timezone)},{" "}
          {formatTime(call.startsAt, timezone)}
        </Link>
        <span className="flex items-center gap-1.5">
          {call.outcome ? (
            <Pill tone={TEMPERATURE_TONE[call.outcome]}>
              {TEMPERATURE_LABEL[call.outcome]}
            </Pill>
          ) : null}
          {due ? (
            <Pill tone="danger">Notes due</Pill>
          ) : (
            <Pill tone={pill.tone}>{next ? "Next call" : pill.label}</Pill>
          )}
        </span>
      </div>
      {next && call.meetUrl ? (
        <a
          href={call.meetUrl}
          target="_blank"
          rel="noreferrer"
          className="text-gd-green-deep mt-2 inline-flex items-center gap-1.5 text-[12.5px] font-medium underline-offset-4 hover:underline"
        >
          <Video className="size-3.5" />
          Google Meet link
          <ExternalLink className="size-3" />
        </a>
      ) : null}
      {call.notes ? (
        <p className="mt-2 line-clamp-5 text-[13px] leading-[1.6] break-words whitespace-pre-wrap text-black/70">
          {call.notes}
        </p>
      ) : null}
      {call.savedBy ? (
        <p className="mt-1.5 text-[11.5px] text-black/45">
          Notes by {call.savedBy}
        </p>
      ) : null}
      {call.cancelReason ? (
        <p className="mt-1.5 text-[12.5px] text-black/55">
          {call.cancelReason}
        </p>
      ) : null}
    </div>
  );
}

function NoteForm({
  personId,
  onDone,
}: {
  personId: string;
  onDone: () => void;
}) {
  const [body, setBody] = useState("");
  const { pending, problem, save } = useSave();
  return (
    <form
      className="space-y-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        save(() => addNote(personId, body), {
          notice: "Note added",
          done: onDone,
        });
      }}
    >
      <TextField
        id="note-body"
        label="Note"
        value={body}
        onChange={setBody}
        maxLength={8000}
        autoFocus
        long
      />
      <FormEnd
        pending={pending}
        disabled={!body.trim()}
        label="Add note"
        problem={problem?.message}
        onCancel={onDone}
      />
    </form>
  );
}

function MessageForm({
  person,
  today,
  onDone,
}: {
  person: Person;
  today: string;
  onDone: () => void;
}) {
  const [direction, setDirection] = useState<"sent" | "received">("sent");
  const [body, setBody] = useState("");
  const [date, setDate] = useState(today);
  const { pending, problem, save } = useSave();
  return (
    <form
      className="space-y-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        save(() => logMessage(person.id, { direction, body, date }), {
          notice: direction === "sent" ? "Message logged" : "Reply logged",
          done: onDone,
        });
      }}
    >
      <div
        role="radiogroup"
        aria-label="Direction"
        className="grid grid-cols-2 gap-1.5"
      >
        {(
          [
            ["sent", "We sent it"],
            ["received", "They replied"],
          ] as const
        ).map(([value, label]) => (
          <Button
            key={value}
            type="button"
            role="radio"
            aria-checked={direction === value}
            variant="bare"
            size="none"
            onClick={() => setDirection(value)}
            className={cn(
              "focus-visible:ring-gd-green/40 h-9 rounded-xl border text-[13px]! transition duration-150 focus-visible:ring-2",
              direction === value
                ? "border-gd-panel-dark bg-gd-panel-dark font-semibold! text-white"
                : "border-black/[0.09] bg-white text-black/65 hover:border-black/25 hover:text-black",
            )}
          >
            {label}
          </Button>
        ))}
      </div>
      <TextField
        id="message-body"
        label={direction === "sent" ? "Message" : "What they replied"}
        value={body}
        onChange={setBody}
        placeholder={direction === "sent" ? "Optional" : undefined}
        maxLength={8000}
        long
      />
      <DateField label="Date" value={date} onChange={setDate} />
      <FormEnd
        pending={pending}
        disabled={direction === "received" && !body.trim()}
        label={direction === "sent" ? "Log message" : "Log reply"}
        problem={problem?.message}
        onCancel={onDone}
      />
    </form>
  );
}
