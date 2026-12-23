"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { CalendarCheck, X } from "lucide-react";

import { bookCall, leadNotes } from "@/app/(admin)/sales/actions";
import {
  IdeaEditor,
  type IdeaEditorHandle,
} from "@/components/admin/projects/idea-editor";
import {
  FormatButton,
  FormatOverlay,
  type FormatState,
} from "@/components/admin/sales/format-button";
import { showAnswer } from "@/lib/sales/google-answer";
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
import { HoverLink } from "@/components/admin/link-wait";
import { Button } from "@/components/ui/button";
import {
  Choose,
  FormDialog,
  FormField,
  DatePicker,
  TimePicker,
} from "@/components/admin/sales/controls";
import { DialogFooter } from "@/components/ui/dialog";
import { FieldTitle } from "@/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item";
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
import type {
  Campaign,
  Person,
  SalesOptions,
  SalesSettings,
} from "@/lib/sales/types";
import type { PersonInput } from "@/lib/sales/validate";
import { cn } from "@/lib/utils";

const LENGTHS = [15, 30, 45, 60, 90, 120];

const lengthLabel = (minutes: number) =>
  minutes < 60
    ? `${minutes} min`
    : minutes === 60
      ? "1 hour"
      : `${minutes / 60} hours`;

export function BookDialog({
  open,
  startsAt,
  person,
  settings,
  team,
  campaigns,
  onClose,
  onBooked,
}: {
  open: boolean;
  startsAt: string | null;
  person: Person | null;
  settings: SalesSettings;
  team: SalesOptions["team"];
  campaigns: Campaign[];
  onClose: () => void;
  onBooked: (startsAt: string) => void;
}) {
  return (
    <FormDialog open={open} onClose={onClose} title="Book a meeting" wide>
      {open ? (
        <BookForm
          startsAt={startsAt}
          person={person}
          settings={settings}
          team={team}
          campaigns={campaigns}
          onClose={onClose}
          onBooked={onBooked}
        />
      ) : null}
    </FormDialog>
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
  team,
  campaigns,
  onClose,
  onBooked,
}: {
  startsAt: string | null;
  person: Person | null;
  settings: SalesSettings;
  team: SalesOptions["team"];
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
  const [formatting, setFormatting] = useState<FormatState | null>(null);
  const [touched, setTouched] = useState(false);
  const [also, setAlso] = useState<string[]>([]);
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
              also,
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
      <FormField label="Lead">
        {lead ? (
          <Item variant="outline" size="xs">
            <ItemContent className="min-w-0">
              <ItemTitle>
                {lead.fullName || lead.linkedinUrl || "No name"}
              </ItemTitle>
              {roleAtCompany(lead) ? (
                <ItemDescription>{roleAtCompany(lead)}</ItemDescription>
              ) : null}
            </ItemContent>
            <ItemActions>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setLead(null);
                  setValue(EMPTY_PERSON);
                  setProblem(null);
                  refill(EMPTY_DOC);
                }}
              >
                <X data-icon="inline-start" />
                Change
              </Button>
            </ItemActions>
          </Item>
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
      </FormField>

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
        <FormField label="Date">
          <DatePicker
            label="Date"
            value={date}
            onChange={(next) => next && setDate(next)}
          />
        </FormField>
        <FormField label="Start">
          <TimePicker label="Start" value={clock} onChange={setClock} />
        </FormField>
        <FormField label="Length">
          <Choose
            label="Length"
            value={String(minutes)}
            onChange={(next) => setMinutes(Number(next))}
            options={lengths.map((item) => ({
              value: String(item),
              label: lengthLabel(item),
            }))}
          />
        </FormField>
      </div>
      <p className="text-muted-foreground -mt-1.5 text-sm tabular-nums">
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

      {team.length ? (
        <FormField label="Also email">
          <ToggleGroup
            type="multiple"
            variant="outline"
            size="sm"
            spacing={1.5}
            aria-label="Also email"
            value={also}
            onValueChange={setAlso}
            className="w-full flex-wrap"
          >
            {team.map((member) => (
              <ToggleGroupItem
                key={member.id}
                value={member.id}
                className="data-[state=on]:bg-foreground data-[state=on]:text-background max-w-full px-3 pointer-coarse:h-10"
              >
                <span className="truncate">{member.name}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </FormField>
      ) : null}

      <div className="min-w-0">
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <FieldTitle>Context</FieldTitle>
          <FormatButton editor={box} onProgress={setFormatting} />
        </div>
        <div className="relative">
          <div
            aria-busy={Boolean(formatting)}
            className={cn(
              "border-border bg-card has-[[contenteditable=true]:focus]:border-ring flex h-80 flex-col overflow-hidden rounded-xl border transition duration-200",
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
          <FormatOverlay state={formatting} />
        </div>
      </div>

      {problem ? (
        <Problem>
          {problem.message}
          {problem.existingId ? (
            <>
              {" "}
              <HoverLink
                href={`/sales/calendar?person=${problem.existingId}&date=${date}`}
                className="font-semibold underline underline-offset-4"
              >
                Book with that lead
              </HoverLink>
            </>
          ) : null}
        </Problem>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onClose}>
          Cancel
        </Button>
        <SubmitButton pending={pending} disabled={!chosen} icon={CalendarCheck}>
          Book meeting
        </SubmitButton>
      </DialogFooter>
    </form>
  );
}
