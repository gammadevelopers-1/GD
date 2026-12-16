"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Building2,
  CalendarPlus,
  ExternalLink,
  Globe,
  NotebookPen,
  Pencil,
  Trash2,
  UserRound,
  Video,
} from "lucide-react";

import {
  removePerson,
  savePerson,
  setLeadOwner,
  setTemperature,
} from "@/app/(admin)/sales/actions";
import { ConfirmAction, Modal } from "@/components/admin/projects/modal";
import { FileDrop, FileList } from "@/components/admin/sales/files";
import {
  Crumbs,
  Fact,
  Nothing,
  Panel,
  Problem,
  ProfileBadge,
} from "@/components/admin/sales/parts";
import { PersonForm } from "@/components/admin/sales/person-form";
import { StepList } from "@/components/admin/sales/steps";
import { Timeline } from "@/components/admin/sales/timeline";
import { useMoveLead } from "@/components/admin/sales/use-move-lead";
import { useSave } from "@/components/admin/sales/use-save";
import { FormSelect } from "@/components/common/form-select";
import { Pill } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FOCUS_RING, PANEL, TONE_SOFT } from "@/lib/admin-ui";
import { formatShortDay, formatTime } from "@/lib/booking/schedule";
import type { SalesResult } from "@/data/sales";
import {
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
import type { PersonInput } from "@/lib/sales/validate";
import { cn } from "@/lib/utils";

const PILL_SELECT =
  "h-9! w-auto gap-1.5 rounded-full border-black/10 bg-white px-3.5 text-[12.5px]! font-medium!";

type Keep = (change: Partial<PersonInput>) => Promise<SalesResult<string>>;

export function PersonScreen({
  page,
  options,
  now,
  canRemove,
}: {
  page: PersonPage;
  options: SalesOptions;
  now: number;
  canRemove: boolean;
}) {
  const { person, meetings, steps, files, events } = page;
  const { settings, today, team } = options;
  const { timezone } = settings;
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const { move, moving, dialog } = useMoveLead();
  const { pending: saving, save } = useSave();
  const pending = saving || moving;
  const keep: Keep = (change) => savePerson(person.id, change);

  const next = meetings
    .filter(
      (call) =>
        call.status === "booked" && new Date(call.endsAt).getTime() > now,
    )
    .at(-1);
  const others = meetings.filter((call) => call !== next);
  const profile = options.profiles.find((item) => item.id === person.profileId);
  const role = [roleText(person), person.company].filter(Boolean).join(", ");
  const name = person.fullName || "No name";

  return (
    <div className="mx-auto max-w-[1400px]">
      <Crumbs
        items={[
          { label: "Campaigns", href: "/sales/campaigns" },
          ...(person.campaignId
            ? [
                {
                  label: person.campaign || "Untitled campaign",
                  href: `/sales/campaigns/${person.campaignId}`,
                },
              ]
            : []),
          { label: name },
        ]}
      />

      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[1.75rem] leading-[1.05] font-semibold tracking-[-0.05em] break-words text-[#14171a] sm:text-[2rem]">
            {name}
          </h1>
          {role || profile ? (
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
              {role ? (
                <span className="max-w-3xl text-[13px] leading-5 text-black/60">
                  {role}
                </span>
              ) : null}
              {profile ? (
                <ProfileBadge name={profile.name} color={profile.color} />
              ) : null}
            </div>
          ) : null}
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
              label: STAGE_LABEL[stage],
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
                label: member.name,
              })),
            ]}
          />
          <Button asChild variant="admin-cta" size="admin" data-button-fill>
            <Link
              href={
                next
                  ? `/sales/meetings/${next.id}`
                  : `/sales/calendar?person=${person.id}`
              }
            >
              <CalendarPlus className="size-4" />
              <span className="button-fill-fx__label">
                {next ? "Open the call" : "Book a call"}
              </span>
            </Link>
          </Button>
        </div>
      </header>

      <div className="mt-6 mb-4 grid gap-3 sm:grid-cols-3">
        <LinkBox
          id="link-person"
          label="LinkedIn profile"
          icon={UserRound}
          value={person.linkedinUrl}
          onSave={(linkedinUrl) => keep({ linkedinUrl })}
        />
        <LinkBox
          id="link-company"
          label="Company LinkedIn"
          icon={Building2}
          value={person.companyLinkedinUrl ?? ""}
          onSave={(companyLinkedinUrl) => keep({ companyLinkedinUrl })}
        />
        <LinkBox
          id="link-website"
          label="Company website"
          icon={Globe}
          value={person.companyWebsite ?? ""}
          onSave={(companyWebsite) => keep({ companyWebsite })}
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Panel
            title="Details"
            action={
              <Button
                type="button"
                variant="admin-ghost"
                size="admin-xs"
                onClick={() => setEditing(true)}
                className="text-xs! font-medium!"
              >
                <Pencil className="size-3.5" />
                Edit
              </Button>
            }
          >
            <Details person={person} options={options} />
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
              question={`Remove ${name}? The page, notes and files disappear from Sales. Adding the same LinkedIn profile later brings them back.`}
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

        <div className="space-y-4">
          <NoteBox
            id="note-summary"
            label="Conversation summary"
            placeholder="What was said on LinkedIn, with dates"
            value={person.replySummary}
            onSave={(replySummary) => keep({ replySummary })}
          />
          <NoteBox
            id="note-prep"
            label="Before the call"
            placeholder="Points from chats before the meeting"
            value={person.callPrep ?? ""}
            onSave={(callPrep) => keep({ callPrep })}
          />
          <Panel title="Files">
            <div className="space-y-3.5">
              <FileDrop personId={person.id} />
              {files.length ? <FileList files={files} /> : null}
            </div>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel title="Calls">
            <div className="space-y-3">
              {next ? (
                <NextCall call={next} timezone={timezone} />
              ) : (
                <Nothing>No call booked.</Nothing>
              )}
              {others.map((call) => (
                <CallRow
                  key={call.id}
                  call={call}
                  timezone={timezone}
                  now={now}
                />
              ))}
            </div>
          </Panel>
          {steps.length ? (
            <Panel title="Next steps">
              <StepList steps={steps} today={today} team={team} empty="" />
            </Panel>
          ) : null}
          <Panel title="Timeline">
            <Timeline events={events} timezone={timezone} />
          </Panel>
        </div>
      </div>

      {dialog}
      <Modal
        open={editing}
        onClose={() => setEditing(false)}
        title={`Edit ${name}`}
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

const shortLink = (url: string) =>
  url
    .replace(/^https?:\/\/(www\.)?/i, "")
    .replace(/\/+$/, "")
    .replace(/^linkedin\.com\//i, "");

function LinkBox({
  id,
  label,
  icon: Icon,
  value,
  onSave,
}: {
  id: string;
  label: string;
  icon: typeof Globe;
  value: string;
  onSave: (value: string) => Promise<SalesResult<string>>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const { pending, problem, save } = useSave();

  const commit = () => {
    if (draft.trim() === value) {
      setEditing(false);
      return;
    }
    save(() => onSave(draft.trim()), {
      notice: draft.trim() ? `${label} saved` : `${label} removed`,
      done: () => setEditing(false),
    });
  };

  const tile = (
    <span
      aria-hidden
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-xl",
        value && !editing
          ? "bg-gd-panel-dark text-white"
          : "bg-black/[0.05] text-black/45",
      )}
    >
      <Icon className="size-4" />
    </span>
  );

  if (value && !editing)
    return (
      <div
        className={cn(
          PANEL,
          "group relative flex min-w-0 items-center gap-3 p-3 transition-colors duration-150 hover:border-black/20",
        )}
      >
        {tile}
        <div className="min-w-0 flex-1">
          <p className="text-[11.5px] text-black/50">{label}</p>
          <a
            href={value}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              "block truncate rounded text-[13px] font-semibold group-hover:underline group-hover:underline-offset-4 after:absolute after:inset-0",
              FOCUS_RING,
            )}
          >
            {shortLink(value)}
          </a>
        </div>
        <ExternalLink className="size-3.5 shrink-0 text-black/40" />
        <Button
          type="button"
          variant="admin-icon"
          size="none"
          aria-label={`Change ${label}`}
          onClick={() => {
            setDraft(value);
            setEditing(true);
          }}
          className="relative z-10 size-7 shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <Pencil className="size-3.5" />
        </Button>
      </div>
    );

  return (
    <form
      className={cn(
        PANEL,
        "flex min-w-0 items-center gap-3 p-3",
        pending && "opacity-70",
      )}
      onSubmit={(event) => {
        event.preventDefault();
        commit();
      }}
    >
      {tile}
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="text-[11.5px] text-black/50">
          {label}
        </label>
        <Input
          id={id}
          variant="admin-sm"
          value={draft}
          autoFocus={editing}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setDraft(value);
              setEditing(false);
            }
          }}
          placeholder="Paste the link"
          inputMode="url"
          className="mt-0.5 h-8 text-[13px]"
        />
        {problem ? (
          <Problem className="mt-1.5">{problem.message}</Problem>
        ) : null}
      </div>
    </form>
  );
}

function NoteBox({
  id,
  label,
  placeholder,
  value,
  onSave,
}: {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onSave: (value: string) => Promise<SalesResult<string>>;
}) {
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  const [saved, setSaved] = useState(false);
  const { pending, problem, save } = useSave();

  if (value !== seen) {
    setSeen(value);
    setDraft(value);
  }

  const changed = draft.trim() !== value.trim();
  const commit = () => {
    if (!changed) return;
    save(() => onSave(draft), { done: () => setSaved(true) });
  };

  return (
    <section className={cn(PANEL, "min-w-0 p-4 sm:p-5")}>
      <div className="mb-2.5 flex min-h-7 items-center justify-between gap-3">
        <label
          htmlFor={id}
          className="text-[14px] font-semibold tracking-[-0.02em]"
        >
          {label}
        </label>
        <span aria-live="polite" className="text-[11.5px] text-black/45">
          {pending ? "Saving" : saved && !changed ? "Saved" : ""}
        </span>
      </div>
      <Textarea
        id={id}
        variant="admin"
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
          setSaved(false);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter")
            commit();
        }}
        placeholder={placeholder}
        maxLength={8000}
        className="min-h-32 text-[13px] leading-[1.6]"
      />
      {problem ? <Problem className="mt-2">{problem.message}</Problem> : null}
    </section>
  );
}

function Details({
  person,
  options,
}: {
  person: Person;
  options: SalesOptions;
}) {
  const profile = options.profiles.find((item) => item.id === person.profileId);
  const won =
    person.stage === "won" && person.wonValue
      ? `${person.wonService}, ${money(person.wonValue, person.wonCurrency)}`
      : null;
  const facts: [string, React.ReactNode][] = [
    ["Job title", roleText(person)],
    ["Company", person.company],
    ["Location", person.location],
    [
      "Email",
      person.email ? (
        <a
          key="email"
          href={`mailto:${person.email}`}
          className={cn(
            "rounded underline-offset-4 hover:underline",
            FOCUS_RING,
          )}
        >
          {person.email}
        </a>
      ) : null,
    ],
    ["Phone", person.phone],
    [
      "Our LinkedIn profile",
      profile ? (
        <ProfileBadge key="profile" name={profile.name} color={profile.color} />
      ) : null,
    ],
    [
      "Campaign",
      person.campaignId ? (
        <Link
          key="campaign"
          href={`/sales/campaigns/${person.campaignId}`}
          className={cn(
            "rounded underline-offset-4 hover:underline",
            FOCUS_RING,
          )}
        >
          {person.campaign || "Untitled campaign"}
        </Link>
      ) : null,
    ],
    ["Background", person.background],
    ["Won", won],
    ["Lost because", person.lostReason],
    ["Revisit on", person.revisitOn ? shortDay(person.revisitOn) : null],
  ];
  const shown = facts.filter(([, value]) => value);
  if (!shown.length) return <Nothing>No details yet.</Nothing>;
  return (
    <dl className="space-y-4">
      {shown.map(([label, value]) => (
        <Fact key={label} label={label}>
          {value}
        </Fact>
      ))}
    </dl>
  );
}

function NextCall({ call, timezone }: { call: Call; timezone: string }) {
  return (
    <div className="bg-gd-panel-dark rounded-xl p-4 text-white">
      <p className="text-[11.5px] text-white/60">Next call</p>
      <p className="font-display mt-1 text-[1.35rem] leading-tight font-semibold tracking-[-0.03em] tabular-nums">
        {formatShortDay(call.startsAt, timezone)},{" "}
        {formatTime(call.startsAt, timezone)}
      </p>
      {call.host ? (
        <p className="mt-1 text-[12px] text-white/60">With {call.host}</p>
      ) : null}
      <div className="mt-3.5 flex flex-wrap gap-2">
        {call.meetUrl ? (
          <Button
            asChild
            variant="admin-secondary"
            size="admin-sm"
            className="text-xs! font-semibold!"
          >
            <a href={call.meetUrl} target="_blank" rel="noopener noreferrer">
              <Video className="size-3.5" />
              Join Google Meet
            </a>
          </Button>
        ) : null}
        <Button
          asChild
          variant="bare"
          size="none"
          className="h-8 rounded-lg px-2.5 text-xs! font-medium! text-white/80 hover:bg-white/10 hover:text-white"
        >
          <Link href={`/sales/meetings/${call.id}`}>
            <NotebookPen className="size-3.5" />
            Open the call
          </Link>
        </Button>
      </div>
    </div>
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
}: {
  call: Call;
  timezone: string;
  now: number;
}) {
  const due =
    call.status === "booked" && new Date(call.endsAt).getTime() <= now;
  const pill = CALL_PILL[call.status];
  return (
    <div className="rounded-xl border border-black/[0.07] bg-white p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={`/sales/meetings/${call.id}`}
          className={cn(
            "rounded text-[13px] font-semibold tabular-nums underline-offset-4 hover:underline",
            FOCUS_RING,
          )}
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
            <Pill tone={pill.tone}>{pill.label}</Pill>
          )}
        </span>
      </div>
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
