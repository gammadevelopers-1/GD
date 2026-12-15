"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  CalendarClock,
  CalendarX2,
  Lock,
  RefreshCw,
  UserRoundX,
  Video,
} from "lucide-react";

import {
  cancelCall,
  markNoShow,
  retrySync,
  saveCall,
} from "@/app/(admin)/sales/actions";
import { ConfirmAction, Modal } from "@/components/admin/projects/modal";
import { FileForm, FileList } from "@/components/admin/sales/files";
import {
  Crumbs,
  Fact,
  Nothing,
  OutLink,
  Panel,
  Problem,
  SubmitButton,
} from "@/components/admin/sales/parts";
import { TextField } from "@/components/admin/sales/person-fields";
import { PersonForm } from "@/components/admin/sales/person-form";
import {
  AddStepButton,
  StepForm,
  StepList,
} from "@/components/admin/sales/steps";
import { useSave } from "@/components/admin/sales/use-save";
import { Field, Pill } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import { TONE_SOFT } from "@/lib/admin-ui";
import {
  formatRange,
  formatShortDay,
  formatTime,
  zoneCity,
} from "@/lib/booking/schedule";
import {
  roleAtCompany,
  TEMPERATURE_LABEL,
  TEMPERATURE_TONE,
  TEMPERATURES,
  type Temperature,
} from "@/lib/sales/stages";
import type { Call, CallPage, SalesOptions } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

export function CallScreen({
  page,
  options,
  viewerId,
  now,
}: {
  page: CallPage;
  options: SalesOptions;
  viewerId: string;
  now: number;
}) {
  const { meeting: call, person, steps, files } = page;
  const { settings, today, team } = options;
  const { timezone } = settings;
  const [editing, setEditing] = useState(false);
  const started = new Date(call.startsAt).getTime() <= now;
  const open = call.status === "booked";

  return (
    <div className="mx-auto max-w-[1280px]">
      <Crumbs
        items={[
          { label: "Sales", href: "/sales" },
          { label: "Calendar", href: "/sales/calendar" },
          { label: call.name || "No name" },
        ]}
      />

      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="font-display text-[1.75rem] leading-[1.05] font-semibold tracking-[-0.05em] break-words text-[#14171a] sm:text-[2rem]">
              Call with {call.name}
            </h1>
            <CallPill call={call} now={now} />
          </div>
          <p className="mt-2 flex flex-wrap gap-x-2 gap-y-1 text-[13px] text-black/60 tabular-nums">
            {roleAtCompany(call.context) ? (
              <>
                <span>{roleAtCompany(call.context)}</span>
                <span>·</span>
              </>
            ) : null}
            <span className="font-medium text-black/80">
              {formatShortDay(call.startsAt, timezone)},{" "}
              {formatRange(call, timezone)} {zoneCity(timezone)}
            </span>
            {call.timezone && call.timezone !== timezone ? (
              <>
                <span>·</span>
                <span>
                  {formatTime(call.startsAt, call.timezone)} in{" "}
                  {zoneCity(call.timezone)}
                </span>
              </>
            ) : null}
            <span>·</span>
            <span>Host: {call.host ?? settings.host}</span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            asChild
            variant="admin-secondary"
            size="admin-lg"
            className="text-[13px]"
          >
            <Link href={`/sales/people/${call.personId}`}>Person page</Link>
          </Button>
          {open && call.meetUrl ? (
            <Button
              asChild
              variant="admin-cta"
              size="admin-lg"
              data-button-fill
            >
              <a href={call.meetUrl} target="_blank" rel="noreferrer">
                <Video className="size-4" />
                <span className="button-fill-fx__label">Join Meet</span>
              </a>
            </Button>
          ) : null}
        </div>
      </div>

      {open ? (
        <SyncNotice call={call} connected={Boolean(options.google)} />
      ) : null}

      <div className="mt-5 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        <div className="space-y-4">
          <Panel
            title="Before the call"
            action={
              open && !started ? (
                <Button
                  type="button"
                  variant="admin-ghost"
                  size="admin-xs"
                  onClick={() => setEditing(true)}
                  className="text-xs! font-medium!"
                >
                  Edit context
                </Button>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[12px] text-black/50">
                  <Lock className="size-3" />
                  Locked
                </span>
              )
            }
          >
            <Context call={call} />
          </Panel>
          {open ? <CallActions call={call} started={started} /> : null}
          {call.status === "cancelled" ? (
            <Panel title="Cancelled">
              <p className="text-[13px] text-black/65">
                {call.cancelReason ?? "No reason was given."}
              </p>
            </Panel>
          ) : null}
        </div>

        {call.status === "cancelled" ? null : (
          <AfterCall
            call={call}
            steps={steps}
            files={files}
            team={team}
            today={today}
            viewerId={viewerId}
            started={started}
          />
        )}
      </div>

      <Modal
        open={editing}
        onClose={() => setEditing(false)}
        title={`Edit ${person.fullName}`}
        size="lg"
      >
        <PersonForm
          person={person}
          options={options}
          onDone={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      </Modal>
    </div>
  );
}

function CallPill({ call, now }: { call: Call; now: number }) {
  if (call.status === "done" && call.outcome)
    return (
      <Pill tone={TEMPERATURE_TONE[call.outcome]}>
        Finished, {TEMPERATURE_LABEL[call.outcome].toLowerCase()}
      </Pill>
    );
  if (call.status === "no_show") return <Pill tone="warning">No show</Pill>;
  if (call.status === "cancelled") return <Pill tone="muted">Cancelled</Pill>;
  if (new Date(call.endsAt).getTime() <= now)
    return <Pill tone="danger">Notes due</Pill>;
  if (new Date(call.startsAt).getTime() <= now)
    return <Pill tone="ok">Happening now</Pill>;
  return <Pill tone="info">Booked</Pill>;
}

function SyncNotice({ call, connected }: { call: Call; connected: boolean }) {
  const { pending, save } = useSave();
  if (call.syncState === "synced" || !connected) return null;
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-700/25 bg-amber-500/10 px-4 py-3 text-[12.5px] leading-5 text-amber-900">
      <span>
        This call is not in Google Calendar yet.
        {call.syncError ? ` ${call.syncError}` : ""}
      </span>
      <Button
        type="button"
        variant="admin-secondary"
        size="admin-sm"
        disabled={pending}
        onClick={() => save(() => retrySync(call.id), { loud: true })}
        className="text-xs! font-medium!"
      >
        <RefreshCw className={cn("size-3.5", pending && "animate-spin")} />
        Try again
      </Button>
    </div>
  );
}

function Context({ call }: { call: Call }) {
  const { context } = call;
  const facts: [string, React.ReactNode][] = [
    ["Who they are", roleAtCompany(context)],
    ["Background", context.background],
    ["Why they are coming", context.reason],
    ["What they replied", context.replySummary],
    ["What we offered", context.offered],
    [
      "LinkedIn",
      <span key="linkedin" className="flex flex-wrap gap-x-3">
        {context.linkedinUrl ? (
          <OutLink href={context.linkedinUrl}>Profile</OutLink>
        ) : null}
        {context.chatUrl ? (
          <OutLink href={context.chatUrl}>Chat</OutLink>
        ) : null}
      </span>,
    ],
    ["Booked by", call.bookedBy],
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

function CallActions({ call, started }: { call: Call; started: boolean }) {
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const { pending, problem, save } = useSave();
  const router = useRouter();

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        asChild
        variant="admin-secondary"
        size="admin"
        className="text-[13px]"
      >
        <Link href={`/sales/calendar?move=${call.id}`}>
          <CalendarClock className="size-3.5" />
          Reschedule
        </Link>
      </Button>
      {started ? (
        <ConfirmAction
          label={
            <>
              <UserRoundX className="size-3.5" />
              Mark no show
            </>
          }
          confirmLabel="Mark no show"
          question={`${call.name} did not join? The lead goes back to Replied so a new time can be booked.`}
          pending={pending}
          className="focus-visible:ring-gd-green/40 h-9 gap-2 rounded-xl border border-black/[0.1] bg-white px-4 text-[13px]! font-medium! text-black/65 hover:border-black/25 hover:text-black focus-visible:ring-2"
          onConfirm={() =>
            save(() => markNoShow(call.id), {
              notice: "Marked as no show",
              loud: true,
            })
          }
        />
      ) : (
        <Button
          type="button"
          variant="admin-secondary"
          size="admin"
          onClick={() => setCancelling(true)}
          className="text-[13px]! font-medium!"
        >
          <CalendarX2 className="size-3.5" />
          Cancel call
        </Button>
      )}

      <Modal
        open={cancelling}
        onClose={() => setCancelling(false)}
        title={`Cancel the call with ${call.name}`}
      >
        <form
          className="space-y-3.5"
          onSubmit={(event) => {
            event.preventDefault();
            save(() => cancelCall(call.id, reason), {
              notice: "Call cancelled",
              done: () => {
                setCancelling(false);
                router.push(`/sales/people/${call.personId}`);
              },
            });
          }}
        >
          <TextField
            id="cancel-reason"
            label="Reason"
            value={reason}
            onChange={setReason}
            placeholder="Optional"
            maxLength={500}
            autoFocus
          />
          {problem ? <Problem>{problem.message}</Problem> : null}
          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="admin-ghost"
              size="admin-lg"
              onClick={() => setCancelling(false)}
              className="text-[13px]! font-medium!"
            >
              Keep it
            </Button>
            <Button
              type="submit"
              variant="admin-danger"
              size="admin-lg"
              disabled={pending}
              className="px-4 text-[13px]! font-semibold!"
            >
              Cancel the call
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function AfterCall({
  call,
  steps,
  files,
  team,
  today,
  viewerId,
  started,
}: {
  call: Call;
  steps: CallPage["steps"];
  files: CallPage["files"];
  team: SalesOptions["team"];
  today: string;
  viewerId: string;
  started: boolean;
}) {
  const draftKey = `sales-notes-${call.id}`;
  const [notes, setNotes] = useState(call.notes);
  const [outcome, setOutcome] = useState<Temperature | "">(call.outcome ?? "");
  const [adding, setAdding] = useState(false);
  const { pending, problem, save } = useSave();
  const finished = call.status === "done";

  useEffect(() => {
    const draft = window.localStorage.getItem(draftKey);
    if (draft && draft !== call.notes) {
      const frame = requestAnimationFrame(() => setNotes(draft));
      return () => cancelAnimationFrame(frame);
    }
  }, [draftKey, call.notes]);

  const missing = [
    started ? "" : "the call to start",
    notes.trim() ? "" : "notes",
    outcome ? "" : "how it went",
    steps.length ? "" : "one next step",
  ].filter(Boolean);
  const changed = notes.trim() !== call.notes || outcome !== call.outcome;

  return (
    <Panel title="After the call">
      <div className="space-y-5">
        <form
          id="call-form"
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            save(() => saveCall(call.id, { notes, outcome }), {
              notice: "Meeting saved",
              done: () => window.localStorage.removeItem(draftKey),
            });
          }}
        >
          <TextField
            id="call-notes"
            label="Meeting notes"
            value={notes}
            onChange={(value) => {
              setNotes(value);
              window.localStorage.setItem(draftKey, value);
            }}
            placeholder="What was said, what they need, what was agreed"
            maxLength={20000}
            long
          />
          <Field label="How it went">
            <div
              role="radiogroup"
              aria-label="How it went"
              className="grid grid-cols-3 gap-1.5"
            >
              {TEMPERATURES.toReversed().map((value) => (
                <Button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={outcome === value}
                  variant="bare"
                  size="none"
                  onClick={() => setOutcome(value)}
                  className={cn(
                    "focus-visible:ring-gd-green/40 h-10 rounded-xl border text-[13px]! transition duration-150 focus-visible:ring-2",
                    outcome === value
                      ? cn(TONE_SOFT[TEMPERATURE_TONE[value]], "font-semibold!")
                      : "border-black/[0.09] bg-white text-black/65 hover:border-black/25 hover:text-black",
                  )}
                >
                  {TEMPERATURE_LABEL[value]}
                </Button>
              ))}
            </div>
          </Field>
        </form>

        <section>
          <div className="mb-1.5 flex items-center justify-between">
            <h3 className="text-[12px] font-medium text-black/65">
              Next steps
            </h3>
            <AddStepButton onClick={() => setAdding(true)} />
          </div>
          <div className="rounded-xl border border-black/[0.07] bg-white px-3.5 py-2.5">
            <StepList
              steps={steps}
              today={today}
              team={team}
              empty="Add what happens next, who does it and by when."
            />
          </div>
        </section>

        <section>
          <h3 className="mb-1.5 text-[12px] font-medium text-black/65">
            Files
          </h3>
          <div className="space-y-4">
            {files.length ? <FileList files={files} /> : null}
            <FileForm
              personId={call.personId}
              meetingId={call.id}
              first="sent"
            />
          </div>
        </section>

        <div className="border-t border-black/[0.07] pt-4">
          {problem ? (
            <Problem className="mb-3">{problem.message}</Problem>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {missing.length ? (
              <Nothing>
                <Lock className="-mt-0.5 mr-1.5 inline size-3" />
                Waiting for {missing.join(", ")}
              </Nothing>
            ) : finished && !changed ? (
              <Nothing>
                Saved by {call.savedBy ?? "the team"}. Change anything to save
                again.
              </Nothing>
            ) : (
              <span />
            )}
            <SubmitButton
              form="call-form"
              pending={pending}
              disabled={Boolean(missing.length) || (finished && !changed)}
            >
              Save meeting
            </SubmitButton>
          </div>
        </div>
      </div>

      <Modal
        open={adding}
        onClose={() => setAdding(false)}
        title="Add next step"
      >
        <StepForm
          personId={call.personId}
          meetingId={call.id}
          team={team}
          today={today}
          defaultWho={viewerId}
          onDone={() => setAdding(false)}
        />
      </Modal>
    </Panel>
  );
}
