"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { CalendarCheck, X } from "lucide-react";

import { bookCall, leadNotes } from "@/app/(admin)/sales/actions";
import {
  IdeaEditor,
  type IdeaEditorHandle,
} from "@/components/admin/projects/idea-editor";
import { FormatButton } from "@/components/admin/sales/format-button";
import { showAnswer } from "@/lib/sales/google-answer";
import { Modal } from "@/components/admin/projects/modal";
import { Problem, SubmitButton } from "@/components/admin/sales/parts";
import {
  CampaignField,
  EMPTY_PERSON,
  newestCampaign,
  personInput,
  TextField,
} from "@/components/admin/sales/person-fields";
import { PersonPicker } from "@/components/admin/sales/person-picker";
import { useSave } from "@/components/admin/sales/use-save";
import { FormDatePicker } from "@/components/common/form-date-picker";
import { FormSelect } from "@/components/common/form-select";
import { Field } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import {
  clockOf,
  dayKey,
  formatRange,
  formatShortDay,
  formatTime,
  zonedToUtc,
  zoneCity,
} from "@/lib/booking/schedule";
import { EMPTY_DOC } from "@/lib/projects/idea-doc";
import { briefTemplate, notesOf, type Doc } from "@/lib/sales/brief";
import { roleAtCompany } from "@/lib/sales/stages";
import type { Campaign, Person, SalesSettings } from "@/lib/sales/types";
import type { PersonInput } from "@/lib/sales/validate";
import { clockAt, clockLabel } from "@/lib/sales/week";
import { cn } from "@/lib/utils";

const LENGTHS = [15, 30, 45, 60, 90, 120];

const lengthLabel = (minutes: number) =>
  minutes < 60
    ? `${minutes} min`
    : minutes === 60
      ? "1 hour"
      : `${minutes / 60} hours`;

const CLOCKS = Array.from({ length: 96 }, (_, index) => clockAt(index * 15));

export function BookDialog({
  open,
  startsAt,
  person,
  settings,
  campaigns,
  onClose,
  onBooked,
}: {
  open: boolean;
  startsAt: string | null;
  person: Person | null;
  settings: SalesSettings;
  campaigns: Campaign[];
  onClose: () => void;
  onBooked: (startsAt: string) => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Book a meeting" size="lg">
      {open ? (
        <BookForm
          startsAt={startsAt}
          person={person}
          settings={settings}
          campaigns={campaigns}
          onClose={onClose}
          onBooked={onBooked}
        />
      ) : null}
    </Modal>
  );
}

function templateFor(lead: Person | PersonInput, notes: Doc = EMPTY_DOC) {
  return briefTemplate(
    {
      ...lead,
      roleKind: lead.roleKind || null,
      temperature: "temperature" in lead ? lead.temperature : null,
      profile: "profile" in lead ? lead.profile : null,
    },
    notes,
  );
}

function BookForm({
  startsAt,
  person,
  settings,
  campaigns,
  onClose,
  onBooked,
}: {
  startsAt: string | null;
  person: Person | null;
  settings: SalesSettings;
  campaigns: Campaign[];
  onClose: () => void;
  onBooked: (startsAt: string) => void;
}) {
  const { timezone } = settings;
  const first = startsAt ?? new Date().toISOString();
  const [lead, setLead] = useState<Person | null>(person);
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState<PersonInput>(
    person ? personInput(person) : EMPTY_PERSON,
  );
  const [date, setDate] = useState(dayKey(first, timezone));
  const [clock, setClock] = useState(clockOf(first, timezone));
  const [minutes, setMinutes] = useState(settings.callMinutes);
  const [brief, setBrief] = useState<unknown>(() =>
    person ? templateFor(person) : EMPTY_DOC,
  );
  const [editor, setEditor] = useState(0);
  const box = useRef<IdeaEditorHandle>(null);
  const [formatting, setFormatting] = useState(false);
  const [touched, setTouched] = useState(false);
  const { pending, problem, setProblem, save } = useSave();

  const set = (change: Partial<PersonInput>) =>
    setValue((before) => ({ ...before, ...change }));
  const refill = (next: Doc) => {
    if (touched) return;
    setBrief(next);
    setEditor((count) => count + 1);
  };
  const leadId = lead?.id ?? null;

  const loadNotes = useEffectEvent((id: string) => {
    let live = true;
    leadNotes(id).then((found) => {
      if (!live || touched || !found.ok || !lead) return;
      const notes = notesOf(found.data.notes, lead, found.data.files);
      if (!notes.content.length) return;
      setBrief(templateFor(lead, notes));
      setEditor((count) => count + 1);
    });
    return () => {
      live = false;
    };
  });

  useEffect(() => {
    if (leadId) return loadNotes(leadId);
  }, [leadId]);
  const chosen = Boolean(lead) || adding;
  const start = zonedToUtc(date, clock, timezone).toISOString();
  const slot = {
    startsAt: start,
    endsAt: new Date(
      new Date(start).getTime() + minutes * 60_000,
    ).toISOString(),
  };
  const theirs = value.timezone;
  const lengths = LENGTHS.includes(settings.callMinutes)
    ? LENGTHS
    : [...LENGTHS, settings.callMinutes].sort((a, b) => a - b);

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!chosen) return;
        save(
          () =>
            bookCall({
              personId: lead?.id ?? null,
              person: value,
              startsAt: start,
              minutes,
              brief: JSON.parse(JSON.stringify(brief)),
            }),
          {
            done: (answer) => {
              showAnswer("Meeting booked", answer);
              onBooked(start);
            },
          },
        );
      }}
    >
      <Field label="Lead">
        {lead ? (
          <div className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-black/[0.09] bg-white px-3 py-2">
            <span className="min-w-0">
              <span className="block truncate text-[13.5px] font-semibold">
                {lead.fullName || lead.linkedinUrl || "No name"}
              </span>
              {roleAtCompany(lead) ? (
                <span className="block truncate text-[12px] text-black/55">
                  {roleAtCompany(lead)}
                </span>
              ) : null}
            </span>
            <Button
              type="button"
              variant="admin-ghost"
              size="admin-xs"
              onClick={() => {
                setLead(null);
                setValue(EMPTY_PERSON);
                setProblem(null);
                refill(EMPTY_DOC);
              }}
              className="text-xs! font-medium!"
            >
              <X className="size-3.5" />
              Change
            </Button>
          </div>
        ) : adding ? null : (
          <PersonPicker
            label={null}
            onPick={(found) => {
              setLead(found);
              setValue(personInput(found));
              setProblem(null);
              refill(templateFor(found));
            }}
            onAdd={(fullName) => {
              setAdding(true);
              const next = {
                ...EMPTY_PERSON,
                fullName,
                campaignId: newestCampaign(campaigns),
              };
              setValue(next);
              refill(templateFor(next));
            }}
          />
        )}
      </Field>

      {adding ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            id="book-name"
            label="Name"
            value={value.fullName}
            onChange={(fullName) => set({ fullName })}
            maxLength={160}
            autoFocus={!value.fullName}
          />
          <TextField
            id="book-linkedin"
            label="LinkedIn profile"
            value={value.linkedinUrl}
            onChange={(linkedinUrl) => set({ linkedinUrl })}
            placeholder="linkedin.com/in/name"
            inputMode="url"
          />
          <CampaignField value={value} set={set} campaigns={campaigns} />
        </div>
      ) : lead && !lead.campaignId ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <CampaignField value={value} set={set} campaigns={campaigns} />
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <Field label="Date">
          <FormDatePicker
            name="book-date"
            value={date}
            onValueChange={(next) => next && setDate(next)}
            ariaLabel="Date"
            triggerClassName="h-10! w-full rounded-xl bg-white"
          />
        </Field>
        <Field label="Start">
          <FormSelect
            ariaLabel="Start"
            value={clock}
            onValueChange={(next) => next && setClock(next)}
            triggerClassName="h-10! w-full rounded-xl bg-white tabular-nums"
            options={(CLOCKS.includes(clock) ? CLOCKS : [clock, ...CLOCKS]).map(
              (item) => ({ value: item, label: clockLabel(item) }),
            )}
          />
        </Field>
        <Field label="Length">
          <FormSelect
            ariaLabel="Length"
            value={String(minutes)}
            onValueChange={(next) => next && setMinutes(Number(next))}
            triggerClassName="h-10! w-full rounded-xl bg-white"
            options={lengths.map((item) => ({
              value: String(item),
              label: lengthLabel(item),
            }))}
          />
        </Field>
      </div>
      <p className="-mt-1.5 text-[12.5px] text-black/60 tabular-nums">
        {formatShortDay(start, timezone)}, {formatRange(slot, timezone)}{" "}
        {zoneCity(timezone)} time
        {theirs && theirs !== timezone
          ? `, ${formatTime(start, theirs)} for them in ${zoneCity(theirs)}`
          : ""}
      </p>

      {chosen ? (
        <TextField
          id="book-email"
          label="Their email for the Google invite"
          value={value.email}
          onChange={(email) => set({ email })}
          placeholder="name@company.com"
          type="email"
        />
      ) : null}

      <div className="min-w-0">
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <span className="text-[12px] font-medium text-black/65">Context</span>
          <FormatButton editor={box} onBusy={setFormatting} />
        </div>
        <div
          aria-busy={formatting}
          className={cn(
            "flex h-80 flex-col overflow-hidden rounded-xl border border-black/[0.09] bg-white transition-opacity duration-200",
            formatting && "pointer-events-none opacity-55 select-none",
          )}
        >
          <IdeaEditor
            ref={box}
            key={editor}
            initialDoc={brief as Doc}
            editable
            onChange={(doc) => {
              setBrief(doc);
              setTouched(true);
            }}
            placeholder="Who they are, what was said on LinkedIn and what to talk about"
          />
        </div>
      </div>

      {problem ? (
        <Problem>
          {problem.message}
          {problem.existingId ? (
            <>
              {" "}
              <Link
                href={`/sales/calendar?person=${problem.existingId}&date=${date}`}
                className="font-semibold underline underline-offset-4"
              >
                Book with that lead
              </Link>
            </>
          ) : null}
        </Problem>
      ) : null}

      <div className="flex justify-end gap-2 pt-1">
        <Button
          type="button"
          variant="admin-ghost"
          size="admin-lg"
          onClick={onClose}
          className="text-[13px]! font-medium!"
        >
          Cancel
        </Button>
        <SubmitButton pending={pending} disabled={!chosen} icon={CalendarCheck}>
          Book meeting
        </SubmitButton>
      </div>
    </form>
  );
}
