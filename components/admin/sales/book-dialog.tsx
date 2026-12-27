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
  EMPTY_PERSON,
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
import {
  briefTemplate,
  docIsEmpty,
  notesOf,
  readDoc,
  type Doc,
} from "@/lib/sales/brief";
import { meetingTitle, TITLE_MAX } from "@/lib/sales/meeting-title";
import type {
  Call,
  Campaign,
  Person,
  SalesOptions,
  SalesSettings,
} from "@/lib/sales/types";
import type { PersonInput } from "@/lib/sales/validate";
import { cn } from "@/lib/utils";

const LENGTHS = [15, 30, 45, 60, 90, 120];

const lengthOf = (call: Call) =>
  Math.round(
    (new Date(call.endsAt).getTime() - new Date(call.startsAt).getTime()) /
      60_000,
  );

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
  missed,
  settings,
  team,
  campaigns,
  onClose,
  onBooked,
}: {
  open: boolean;
  startsAt: string | null;
  person: Person | null;
  missed: Call | null;
  settings: SalesSettings;
  team: SalesOptions["team"];
  campaigns: Campaign[];
  onClose: () => void;
  onBooked: (startsAt: string) => void;
}) {
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={missed ? "Reschedule meeting" : "Book a meeting"}
      wide
    >
      {open ? (
        <BookForm
          startsAt={startsAt}
          person={person}
          missed={missed}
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
  missed,
  settings,
  team,
  campaigns,
  onClose,
  onBooked,
}: {
  startsAt: string | null;
  person: Person | null;
  missed: Call | null;
  settings: SalesSettings;
  team: SalesOptions["team"];
  campaigns: Campaign[];
  onClose: () => void;
  onBooked: (startsAt: string) => void;
}) {
  const { timezone } = settings;
  const first = startsAt ?? new Date().toISOString();
  const [lead, setLead] = useState<Person | null>(person);
  const open = campaigns.filter(
    (item) => !item.archived || item.id === person?.campaignId,
  );
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState<PersonInput>(() =>
    person
      ? personInput(person)
      : {
          ...EMPTY_PERSON,
          campaignId: open.length === 1 ? open[0].id : "",
        },
  );
  const [typed, setTyped] = useState<string | null>(missed?.title || null);
  const title = typed ?? meetingTitle(value.company);
  const [date, setDate] = useState(dayKey(first, timezone));
  const [clock, setClock] = useState(clockOf(first, timezone));
  const [minutes, setMinutes] = useState(
    missed ? lengthOf(missed) : settings.callMinutes,
  );
  const before = missed ? readDoc(missed.brief) : EMPTY_DOC;
  const [brief, setBrief] = useState<unknown>(() =>
    !docIsEmpty(before) ? before : person ? templateFor(person) : EMPTY_DOC,
  );
  const [editor, setEditor] = useState(0);
  const box = useRef<IdeaEditorHandle>(null);
  const [formatting, setFormatting] = useState<FormatState | null>(null);
  const [touched, setTouched] = useState(!docIsEmpty(before));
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
  const ready = chosen && Boolean(value.company.trim() && title.trim());
  const start = zonedToUtc(date, clock, timezone).toISOString();
  const slot = {
    startsAt: start,
    endsAt: new Date(
      new Date(start).getTime() + minutes * 60_000,
    ).toISOString(),
  };
  const theirs = value.timezone;
  const lengths = [
    ...new Set([...LENGTHS, settings.callMinutes, minutes]),
  ].sort((a, b) => a - b);

  const clear = (campaignId = value.campaignId) => {
    setLead(null);
    setAdding(false);
    setValue({ ...EMPTY_PERSON, campaignId });
    setTyped(null);
    setProblem(null);
    refill(EMPTY_DOC);
  };
  const pickCampaign = (campaignId: string) => {
    if (lead?.campaignId) clear(campaignId);
    else set({ campaignId });
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        save(
          () =>
            bookCall({
              personId: lead?.id ?? null,
              person: value,
              title,
              startsAt: start,
              minutes,
              brief: JSON.parse(JSON.stringify(brief)),
              also,
            }),
          {
            done: (answer) => {
              showAnswer(
                missed ? "Meeting rescheduled" : "Meeting booked",
                answer,
              );
              onBooked(start);
            },
          },
        );
      }}
    >
      <div className="grid items-start gap-3 sm:grid-cols-2">
        {open.length ? (
          <FormField label="Campaign">
            <Choose
              label="Campaign"
              value={value.campaignId}
              onChange={pickCampaign}
              options={[
                ...(value.campaignId
                  ? []
                  : [{ value: "", label: "Pick a campaign" }]),
                ...open.map((item) => ({
                  value: item.id,
                  label: item.name || "Untitled campaign",
                })),
              ]}
            />
          </FormField>
        ) : null}
        <FormField label="Lead">
          {chosen ? (
            <Item
              variant="outline"
              size="xs"
              className="border-input h-9 flex-nowrap py-0 pr-1 pl-3 sm:h-8"
            >
              <ItemContent className="min-w-0">
                <ItemTitle className="max-w-full">
                  <span className="truncate">
                    {lead
                      ? lead.fullName || lead.linkedinUrl || "No name"
                      : value.fullName || "New lead"}
                  </span>
                </ItemTitle>
              </ItemContent>
              <ItemActions>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => clear()}
                >
                  <X data-icon="inline-start" />
                  Change
                </Button>
              </ItemActions>
            </Item>
          ) : (
            <PersonPicker
              campaign={value.campaignId || null}
              disabled={open.length > 0 && !value.campaignId}
              placeholder={
                open.length > 0 && !value.campaignId
                  ? "Pick a campaign first"
                  : "Search or add new"
              }
              onPick={(found) => {
                setLead(found);
                setValue(personInput(found));
                setTyped(null);
                setProblem(null);
                refill(templateFor(found));
              }}
              onAdd={(fullName) => {
                setAdding(true);
                const next = {
                  ...EMPTY_PERSON,
                  fullName,
                  campaignId: value.campaignId,
                };
                setValue(next);
                refill(templateFor(next));
              }}
            />
          )}
        </FormField>
        {adding ? (
          <>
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
          </>
        ) : null}
        {chosen ? (
          <>
            <TextField
              id="book-company"
              label="Company name (required)"
              value={value.company}
              onChange={(company) => set({ company })}
              maxLength={200}
              required
            />
            <TextField
              id="book-title"
              label="Meeting title (required)"
              value={title}
              onChange={setTyped}
              placeholder="GD x Company"
              maxLength={TITLE_MAX}
              required
            />
          </>
        ) : null}
      </div>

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
        <SubmitButton pending={pending} disabled={!ready} icon={CalendarCheck}>
          {missed ? "Reschedule meeting" : "Book meeting"}
        </SubmitButton>
      </DialogFooter>
    </form>
  );
}
