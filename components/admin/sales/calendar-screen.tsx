"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CalendarCheck, ChevronLeft, ChevronRight, X } from "lucide-react";

import { bookCall, rescheduleCall } from "@/app/(admin)/sales/actions";
import {
  Crumbs,
  Panel,
  Problem,
  SalesHeading,
  SubmitButton,
} from "@/components/admin/sales/parts";
import {
  EMPTY_PERSON,
  personInput,
  RoleField,
  TextField,
  TimezoneField,
} from "@/components/admin/sales/person-fields";
import { PersonPicker } from "@/components/admin/sales/person-picker";
import { useSave } from "@/components/admin/sales/use-save";
import { WeekGrid } from "@/components/admin/sales/week-grid";
import { Field, Pill } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import { INPUT } from "@/lib/admin-ui";
import {
  addDays,
  dayKey,
  formatDateKey,
  formatShortDay,
  formatTime,
  zoneCity,
  type Interval,
} from "@/lib/booking/schedule";
import type {
  CalendarWeek,
  Call,
  Person,
  SalesOptions,
} from "@/lib/sales/types";
import { buildWeek } from "@/lib/sales/week";
import { cn } from "@/lib/utils";

export type GoogleWeek =
  | { state: "off" }
  | { state: "failed"; problem: string }
  | { state: "synced"; busy: Interval[] };

export function CalendarScreen({
  monday,
  now,
  options,
  calendar,
  google,
  person,
  moving,
  slot,
  canSetUp,
}: {
  monday: string;
  now: number;
  options: SalesOptions;
  calendar: CalendarWeek;
  google: GoogleWeek;
  person: Person | null;
  moving: Call | null;
  slot: string | null;
  canSetUp: boolean;
}) {
  const { settings, today } = options;
  const { timezone } = settings;
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(slot);

  const grid = useMemo(
    () =>
      buildWeek({
        monday,
        settings,
        calls: calendar.meetings,
        busy: [
          ...calendar.busy,
          ...(google.state === "synced" ? google.busy : []),
        ],
        now,
        moving: moving ?? undefined,
      }),
    [monday, settings, calendar, google, now, moving],
  );
  const [pickedDay, setDay] = useState(slot ? dayKey(slot, timezone) : "");
  const day =
    grid.days.find((item) => item === pickedDay) ??
    grid.days.find((item) => item >= today) ??
    grid.days[0];

  const link = (week: string | null) => {
    const params = new URLSearchParams();
    if (week) params.set("week", week);
    if (person) params.set("person", person.id);
    if (moving) params.set("move", moving.id);
    const text = params.toString();
    return `/sales/calendar${text ? `?${text}` : ""}`;
  };
  const last = grid.days[grid.days.length - 1];

  return (
    <div className="mx-auto max-w-[1400px]">
      <Crumbs
        items={[{ label: "Sales", href: "/sales" }, { label: "Calendar" }]}
      />
      <SalesHeading
        title={`${settings.host}'s calendar`}
        note={
          google.state === "synced" ? (
            <Pill tone="ok">Synced with Google Calendar</Pill>
          ) : google.state === "failed" ? (
            <Pill tone="danger">Google Calendar is not answering</Pill>
          ) : (
            <Pill tone="warning">Google Calendar not connected</Pill>
          )
        }
      >
        <span className="mr-1 text-[13px] text-black/60 tabular-nums">
          {formatDateKey(grid.days[0], { day: "numeric", month: "short" })} to{" "}
          {formatDateKey(last, { day: "numeric", month: "short" })}
        </span>
        <Button
          asChild
          variant="admin-secondary"
          size="admin"
          className="px-2.5 text-[13px]"
        >
          <Link
            href={link(addDays(monday, -7))}
            aria-label="Week before"
            scroll={false}
          >
            <ChevronLeft className="size-4" />
          </Link>
        </Button>
        <Button
          asChild
          variant="admin-secondary"
          size="admin"
          className="text-[13px]"
        >
          <Link href={link(null)} scroll={false}>
            This week
          </Link>
        </Button>
        <Button
          asChild
          variant="admin-secondary"
          size="admin"
          className="px-2.5 text-[13px]"
        >
          <Link
            href={link(addDays(monday, 7))}
            aria-label="Next week"
            scroll={false}
          >
            <ChevronRight className="size-4" />
          </Link>
        </Button>
      </SalesHeading>

      {google.state === "failed" || (google.state === "off" && canSetUp) ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-700/25 bg-amber-500/10 px-4 py-3 text-[12.5px] leading-5 text-amber-900">
          <span>
            {google.state === "failed"
              ? google.problem
              : `Busy times and Meet links need ${settings.host}'s Google account. Until then only calls booked here are shown.`}
          </span>
          {canSetUp ? (
            <Link
              href="/sales/settings?tab=calendar"
              className="font-semibold underline underline-offset-4"
            >
              Open settings
            </Link>
          ) : null}
        </div>
      ) : null}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div>
          <WeekGrid
            grid={grid}
            timezone={timezone}
            today={today}
            day={day}
            onDay={setDay}
            selected={selected}
            selectedMinutes={settings.callMinutes}
            onSelect={(startsAt) => {
              setSelected(startsAt);
              if (window.innerWidth < 1280)
                document
                  .getElementById("booking-panel")
                  ?.scrollIntoView({ block: "start" });
            }}
          />
          <p className="mt-2.5 text-[12px] text-black/50">
            {zoneCity(timezone)} time, {settings.callMinutes} minute calls
          </p>
        </div>

        <div id="booking-panel" className="scroll-mt-20 xl:sticky xl:top-18">
          {moving ? (
            <MovePanel
              call={moving}
              selected={selected}
              timezone={timezone}
              onDone={() => router.push(`/sales/meetings/${moving.id}`)}
            />
          ) : (
            <BookPanel
              key={person?.id ?? "new"}
              person={person}
              selected={selected}
              timezone={timezone}
              onBooked={(id) => router.push(`/sales/meetings/${id}`)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function SlotField({
  selected,
  timezone,
  theirs,
}: {
  selected: string | null;
  timezone: string;
  theirs: string;
}) {
  return (
    <Field label="Date and time">
      <div
        aria-live="polite"
        className={cn(
          INPUT,
          "flex min-h-10 flex-wrap items-center justify-between gap-x-3 py-2",
          selected ? "border-blue-700/40 bg-blue-600/[0.05]" : "text-black/45",
        )}
      >
        {selected ? (
          <>
            <span className="font-semibold tabular-nums">
              {formatShortDay(selected, timezone)},{" "}
              {formatTime(selected, timezone)}
            </span>
            {theirs && theirs !== timezone ? (
              <span className="text-[12px] text-black/55 tabular-nums">
                {formatTime(selected, theirs)} in {zoneCity(theirs)}
              </span>
            ) : null}
          </>
        ) : (
          "Pick a free time on the calendar"
        )}
      </div>
    </Field>
  );
}

function BookPanel({
  person,
  selected,
  timezone,
  onBooked,
}: {
  person: Person | null;
  selected: string | null;
  timezone: string;
  onBooked: (id: string) => void;
}) {
  const [personId, setPersonId] = useState(person?.id ?? null);
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState(
    person ? personInput(person) : EMPTY_PERSON,
  );
  const { pending, problem, setProblem, save } = useSave();
  const set = (change: Partial<typeof value>) =>
    setValue((before) => ({ ...before, ...change }));
  const chosen = Boolean(personId) || adding;

  const ready =
    chosen &&
    Boolean(selected) &&
    [value.fullName, value.linkedinUrl, value.company].every((text) =>
      text.trim(),
    ) &&
    Boolean(value.roleKind) &&
    (value.roleKind !== "other" || Boolean(value.jobTitle.trim())) &&
    Boolean(value.background.trim()) &&
    Boolean(value.reason.trim());

  const pick = (found: Person) => {
    setPersonId(found.id);
    setAdding(false);
    setValue(personInput(found));
    setProblem(null);
  };

  return (
    <Panel
      title="Book a call"
      action={
        chosen ? (
          <Button
            type="button"
            variant="admin-ghost"
            size="admin-xs"
            onClick={() => {
              setPersonId(null);
              setAdding(false);
              setValue(EMPTY_PERSON);
              setProblem(null);
            }}
            className="text-xs! font-medium!"
          >
            <X className="size-3.5" />
            Clear
          </Button>
        ) : null
      }
    >
      <form
        className="space-y-3.5"
        onSubmit={(event) => {
          event.preventDefault();
          if (!selected) return;
          save(
            () => bookCall({ personId, person: value, startsAt: selected }),
            {
              notice: "Call booked",
              done: ({ id }) => onBooked(id),
            },
          );
        }}
      >
        {adding ? (
          <TextField
            id="book-name"
            label="Person"
            value={value.fullName}
            onChange={(fullName) => set({ fullName })}
            placeholder="Full name"
            maxLength={160}
            autoFocus={!value.fullName}
          />
        ) : (
          <Field label="Person">
            <PersonPicker
              label={personId ? value.fullName : null}
              onPick={pick}
              onAdd={(fullName) => {
                setAdding(true);
                setPersonId(null);
                setValue({ ...EMPTY_PERSON, fullName });
              }}
            />
          </Field>
        )}

        {chosen ? (
          <>
            <TextField
              id="book-linkedin"
              label="LinkedIn profile"
              value={value.linkedinUrl}
              onChange={(linkedinUrl) => set({ linkedinUrl })}
              placeholder="linkedin.com/in/name"
              inputMode="url"
            />
            <TextField
              id="book-company"
              label="Company"
              value={value.company}
              onChange={(company) => set({ company })}
              maxLength={200}
            />
            <RoleField id="book-role" value={value} set={set} />
            <TextField
              id="book-background"
              label="Background"
              value={value.background}
              onChange={(background) => set({ background })}
              placeholder="Who they are, size of the company, what they do"
              maxLength={8000}
              long
            />
            <TextField
              id="book-reason"
              label="Why they are coming"
              value={value.reason}
              onChange={(reason) => set({ reason })}
              placeholder="Their need or problem, and what we offered"
              maxLength={4000}
              long
            />
            <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-1">
              <TimezoneField value={value.timezone} set={set} />
              <TextField
                id="book-email"
                label="Email for the invite"
                value={value.email}
                onChange={(email) => set({ email })}
                placeholder="Optional"
                type="email"
              />
            </div>
          </>
        ) : null}

        <SlotField
          selected={selected}
          timezone={timezone}
          theirs={value.timezone}
        />

        {problem ? (
          <Problem>
            {problem.message}
            {problem.existingId ? (
              <>
                {" "}
                <Link
                  href={`/sales/calendar?person=${problem.existingId}${selected ? `&week=${dayKey(selected, timezone)}&slot=${encodeURIComponent(selected)}` : ""}`}
                  className="font-semibold underline underline-offset-4"
                >
                  Book with that page
                </Link>
              </>
            ) : null}
          </Problem>
        ) : null}

        <SubmitButton
          pending={pending}
          disabled={!ready}
          icon={CalendarCheck}
          className="w-full"
        >
          Book and add to calendar
        </SubmitButton>
      </form>
    </Panel>
  );
}

function MovePanel({
  call,
  selected,
  timezone,
  onDone,
}: {
  call: Call;
  selected: string | null;
  timezone: string;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
  const { pending, problem, save } = useSave();

  return (
    <Panel title={`Reschedule ${call.name}`}>
      <form
        className="space-y-3.5"
        onSubmit={(event) => {
          event.preventDefault();
          if (!selected) return;
          save(() => rescheduleCall(call.id, selected, reason), {
            notice: "Call moved",
            done: onDone,
          });
        }}
      >
        <Field label="Now">
          <p className="text-[13px] text-black/70 tabular-nums">
            {formatShortDay(call.startsAt, timezone)},{" "}
            {formatTime(call.startsAt, timezone)}
          </p>
        </Field>
        <SlotField
          selected={selected}
          timezone={timezone}
          theirs={call.timezone ?? ""}
        />
        <TextField
          id="move-reason"
          label="Reason"
          value={reason}
          onChange={setReason}
          placeholder="Optional"
          maxLength={500}
        />
        {problem ? <Problem>{problem.message}</Problem> : null}
        <SubmitButton
          pending={pending}
          disabled={!selected}
          icon={CalendarCheck}
          className="w-full"
        >
          Move the call
        </SubmitButton>
        <Button asChild variant="admin-ghost" size="admin" className="w-full">
          <Link href={`/sales/meetings/${call.id}`}>Keep the old time</Link>
        </Button>
      </form>
    </Panel>
  );
}
