"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import {
  CalendarClock,
  NotebookPen,
  RefreshCw,
  UserRound,
  Video,
} from "lucide-react";

import { useCanChange, useTab, WriteOnly } from "@/components/admin/can-change";
import {
  markNoShow,
  retrySync,
  saveBrief,
  saveTranscript,
} from "@/app/(admin)/sales/actions";
import { HoverLink, WaitIcon } from "@/components/admin/link-wait";
import { BackLink } from "@/components/admin/back-link";
import { ask } from "@/components/admin/sales/ask";
import { CancelDialog } from "@/components/admin/sales/cancel-dialog";
import { DocBox } from "@/components/admin/sales/doc-box";
import { UnlinkButton } from "@/components/admin/sales/link-event";
import { ShareBrief } from "@/components/admin/sales/share-brief";
import {
  ProfileCell,
  StageCell,
  TemperatureCell,
  type Quick,
} from "@/components/admin/sales/lead-cells";
import { MEETING_TINT, ON_TINT, Panel } from "@/components/admin/sales/parts";
import { ResultFacts } from "@/components/admin/sales/result-facts";
import { ActionItems } from "@/components/admin/sales/steps";
import { useMoveLead } from "@/components/admin/sales/use-move-lead";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Spinner } from "@/components/ui/spinner";
import {
  dayKey,
  formatRange,
  formatShortDay,
  formatTime,
  zoneCity,
} from "@/lib/booking/schedule";
import {
  briefTemplate,
  docIsEmpty,
  notesOf,
  readDoc,
  readLongDoc,
} from "@/lib/sales/brief";
import { roleAtCompany } from "@/lib/sales/stages";
import { untilLabel } from "@/lib/sales/status";
import type { Call, CallPage, Person, SalesOptions } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const BOX =
  "h-[70dvh] min-h-[28rem] rounded-2xl lg:h-[calc(100dvh-6rem-var(--notice))]";

export function CallScreen({
  page,
  options,
  now,
}: {
  page: CallPage;
  options: SalesOptions;
  now: number;
}) {
  const { meeting: call, person, steps } = page;
  const { settings, today, team } = options;
  const { timezone } = settings;
  const started = new Date(call.startsAt).getTime() <= now;
  const ended = new Date(call.endsAt).getTime() <= now;
  const cancelled = call.status === "cancelled";
  const live = call.status === "booked" && !ended;

  const calendar = useTab("sales_calendar");
  const role = [call.title ? call.name : "", roleAtCompany(call.context)]
    .filter(Boolean)
    .join(", ");
  const theirs =
    call.timezone && call.timezone !== timezone ? call.timezone : null;

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <BackLink
          href={
            calendar.see
              ? `/sales/calendar?date=${dayKey(call.startsAt, timezone)}`
              : `/sales/people/${call.personId}`
          }
        >
          {calendar.see ? "Calendar" : call.name || "Lead"}
        </BackLink>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="lg">
            <HoverLink href={`/sales/people/${call.personId}`} mark={false}>
              <WaitIcon icon={UserRound} data-icon="inline-start" />
              Person page
            </HoverLink>
          </Button>
          <ShareBrief
            kind="meeting"
            target={call.id}
            token={call.shareToken ?? null}
          />
        </div>
      </div>

      <header
        className={cn(
          "grid gap-x-10 gap-y-5 rounded-2xl p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center",
          cancelled
            ? "bg-muted"
            : call.status === "no_show"
              ? "bg-bad-faint"
              : MEETING_TINT,
        )}
      >
        <div className="min-w-0">
          <h1 className="min-w-0 text-2xl leading-8 font-semibold tracking-[-0.03em] break-words">
            {call.title || `Meeting with ${call.name || "a lead"}`}
          </h1>
          {role ? (
            <p className="text-muted-foreground mt-0.5 text-[15px] leading-6 break-words">
              {role}
            </p>
          ) : null}
          <p className="mt-3 text-[15px] leading-6 font-medium tabular-nums">
            {formatShortDay(call.startsAt, timezone)},{" "}
            {formatRange(call, timezone)}
          </p>
          <p className="text-muted-foreground text-[13px] leading-5 tabular-nums">
            {theirs
              ? `${formatTime(call.startsAt, theirs)} for them in ${zoneCity(theirs)}. `
              : ""}
            Host: {call.host ?? settings.host}
            {call.alsoTold?.length
              ? `. Also emailed: ${call.alsoTold.join(", ")}`
              : ""}
            {call.movedFrom
              ? `. Moved from ${formatShortDay(call.movedFrom, timezone)}`
              : ""}
            {call.linked ? (
              <>
                . Linked from Google Calendar.{" "}
                <WriteOnly>
                  <UnlinkButton call={call} />
                </WriteOnly>
              </>
            ) : null}
          </p>
        </div>
        <MeetingStep call={call} now={now} timezone={timezone} />
      </header>

      {live ? (
        <SyncNotice call={call} connected={Boolean(options.google)} />
      ) : null}

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21.5rem]">
        <MeetingDocs page={page} options={options} started={started} />

        <aside className="min-w-0 space-y-4">
          {call.resultAt ? (
            <Panel soft title="Result">
              <ResultFacts call={call} />
            </Panel>
          ) : null}
          {cancelled ? null : (
            <ActionItems
              soft
              steps={steps}
              personId={call.personId}
              meetingId={call.id}
              team={team}
              today={today}
            />
          )}
          <LeadPanel person={person} options={options} />
        </aside>
      </div>
    </div>
  );
}

function LeadPanel({
  person,
  options,
}: {
  person: Person;
  options: SalesOptions;
}) {
  const { save } = useSave();
  const { move, dialog } = useMoveLead();
  const quick: Quick = (work, notice, soon) =>
    save(work, { notice, soon, loud: true });
  return (
    <Panel soft title="Lead">
      <div className="flex flex-wrap gap-2">
        <StageCell
          solid
          lead={person}
          today={options.today}
          quick={quick}
          onMove={move}
        />
        <TemperatureCell solid lead={person} quick={quick} />
        <ProfileCell solid lead={person} options={options} quick={quick} />
      </div>
      {dialog}
    </Panel>
  );
}

function MeetingDocs({
  page,
  options,
  started,
}: {
  page: CallPage;
  options: SalesOptions;
  started: boolean;
}) {
  const { meeting: call, person, files, notes, transcript } = page;
  const cancelled = call.status === "cancelled";
  const [tab, setTab] = useState(
    started && !cancelled && call.status !== "no_show"
      ? "transcript"
      : "context",
  );
  const box = useRef<HTMLDivElement>(null);
  const pick = (next: string) => {
    const typing = document.activeElement?.getAttribute("role") === "tab";
    setTab(next);
    if (typing)
      requestAnimationFrame(() =>
        box.current
          ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
          ?.focus(),
      );
  };
  const brief = readDoc(call.brief);
  const profile = options.profiles.find((item) => item.id === person.profileId);
  const context = (
    <DocBox
      id={`context:${call.id}`}
      title="Context"
      heading={!cancelled && tab === "context" ? <DocTabs /> : null}
      initial={
        docIsEmpty(brief)
          ? briefTemplate(
              { ...person, profile: profile?.name ?? null },
              notesOf(notes, person, files),
            )
          : brief
      }
      rev={call.briefRev}
      edited={{ by: call.briefBy, at: call.briefAt }}
      timezone={options.settings.timezone}
      personId={person.id}
      placeholder="Who they are, what was said on LinkedIn and what to talk about"
      onSave={(doc, seen) => saveBrief(call.id, doc, seen)}
      className={BOX}
    />
  );
  if (cancelled) return context;

  return (
    <Tabs
      ref={box}
      value={tab}
      onValueChange={pick}
      className="min-w-0 gap-0 lg:sticky lg:top-[calc(4.5rem+var(--notice))]"
    >
      <TabsContent
        value="context"
        forceMount
        className="data-[state=inactive]:hidden"
      >
        {context}
      </TabsContent>
      <TabsContent
        value="transcript"
        forceMount
        className="data-[state=inactive]:hidden"
      >
        <DocBox
          id={`transcript:${call.id}`}
          title="Transcript"
          heading={tab === "transcript" ? <DocTabs /> : null}
          initial={readLongDoc(transcript)}
          rev={page.transcriptRev}
          edited={{ by: page.transcriptBy, at: page.transcriptAt }}
          timezone={options.settings.timezone}
          personId={person.id}
          meetingId={call.id}
          placeholder="Paste the Kutshot transcript here. You can drop files too."
          onSave={(doc, seen) => saveTranscript(call.id, doc, seen)}
          className={BOX}
        />
      </TabsContent>
    </Tabs>
  );
}

function DocTabs() {
  return (
    <TabsList>
      <TabsTrigger value="context" className="px-2 sm:px-3">
        Context
      </TabsTrigger>
      <TabsTrigger value="transcript" className="px-2 sm:px-3">
        Transcript
      </TabsTrigger>
    </TabsList>
  );
}

function MeetingStep({
  call,
  now,
  timezone,
}: {
  call: Call;
  now: number;
  timezone: string;
}) {
  const [cancelling, setCancelling] = useState(false);
  const { pending, save } = useSave();
  const router = useRouter();
  const started = new Date(call.startsAt).getTime() <= now;
  const ended = new Date(call.endsAt).getTime() <= now;
  const canJoin = Boolean(call.meetUrl) && !ended;
  const canChange = useCanChange();
  const calendar = useTab("sales_calendar");

  const fill = (label: string, strong: boolean) =>
    canChange && call.canFill ? (
      <Button
        type="button"
        size="lg"
        variant={strong ? "admin-cta" : "outline"}
        className={strong ? "max-sm:order-first max-sm:w-full" : ON_TINT}
        onClick={() => ask({ kind: "result", id: call.id })}
      >
        <NotebookPen data-icon="inline-start" />
        {label}
      </Button>
    ) : null;
  const missed = canChange ? (
    <Button
      type="button"
      size="lg"
      variant="outline"
      className={ON_TINT}
      disabled={pending}
      onClick={() =>
        save(() => markNoShow(call.id), {
          notice: "Marked as no show",
          loud: true,
        })
      }
    >
      {pending ? <Spinner data-icon="inline-start" /> : null}
      Didn&apos;t happen
    </Button>
  ) : null;
  const join = (strong: boolean) => (
    <Button
      asChild
      size="lg"
      variant={strong ? "admin-cta" : "outline"}
      className={strong ? "max-sm:order-first max-sm:w-full" : ON_TINT}
    >
      <a href={call.meetUrl ?? ""} target="_blank" rel="noreferrer">
        <Video data-icon="inline-start" />
        Join Google Meet
      </a>
    </Button>
  );
  const again =
    canChange && calendar.change ? (
      <Button asChild variant="admin-cta" size="lg" className="max-sm:w-full">
        <HoverLink
          href={`/sales/calendar?person=${call.personId}`}
          mark={false}
        >
          <WaitIcon icon={CalendarClock} data-icon="inline-start" />
          Reschedule
        </HoverLink>
      </Button>
    ) : null;

  let line: string;
  let late = false;
  let buttons: React.ReactNode;
  if (call.status === "done") {
    line = call.resultAt ? "Done" : "No result yet";
    late = !call.resultAt;
    buttons = call.resultAt
      ? fill("Change the result", false)
      : fill("Add the result", true);
  } else if (call.status === "no_show") {
    line =
      call.flag === "no_show"
        ? "They did not show up, it needs a new time"
        : "They did not show up";
    late = true;
    buttons = (
      <>
        {fill("It did happen", false)}
        {call.flag === "no_show" ? again : null}
      </>
    );
  } else if (call.status === "cancelled") {
    line = call.cancelReason
      ? `Cancelled: ${call.cancelReason}`
      : "This meeting was cancelled";
    buttons = again;
  } else if (started) {
    line = !ended
      ? "Happening now"
      : call.canFill
        ? "How did it go?"
        : `Waiting for ${call.host || "the host"} to say how it went`;
    late = ended;
    buttons = (
      <>
        {canJoin ? join(false) : null}
        {missed}
        {fill("Add the result", true)}
      </>
    );
  } else {
    line = untilLabel(call.startsAt, now, timezone);
    buttons = (
      <>
        <WriteOnly>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className={ON_TINT}
            onClick={() => setCancelling(true)}
          >
            Cancel meeting
          </Button>
        </WriteOnly>
        {canChange && calendar.change ? (
          <Button
            asChild
            size="lg"
            variant={canJoin ? "outline" : "admin-cta"}
            className={canJoin ? ON_TINT : undefined}
          >
            <HoverLink
              href={`/sales/calendar?move=${call.id}&date=${dayKey(call.startsAt, timezone)}`}
              mark={false}
            >
              <WaitIcon icon={CalendarClock} data-icon="inline-start" />
              Reschedule
            </HoverLink>
          </Button>
        ) : null}
        {canJoin ? join(true) : null}
        <CancelDialog
          call={call}
          open={cancelling}
          onClose={() => setCancelling(false)}
          onCancelled={() => {
            setCancelling(false);
            router.push(`/sales/people/${call.personId}`);
          }}
        />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-3 lg:items-end">
      <p
        aria-live="polite"
        className={cn(
          "max-w-sm text-[15px] leading-5 font-medium lg:text-right",
          late && "text-destructive",
        )}
      >
        {line}
      </p>
      {buttons ? (
        <div className="flex flex-wrap gap-2 lg:justify-end">{buttons}</div>
      ) : null}
    </div>
  );
}

function SyncNotice({ call, connected }: { call: Call; connected: boolean }) {
  const { pending, save } = useSave();
  if (call.syncState === "synced" || !connected) return null;
  return (
    <div
      role="status"
      className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50 py-2.5 pr-2.5 pl-4 text-sm"
    >
      <span>
        This meeting is not in Google Calendar yet.
        {call.syncError ? ` ${call.syncError}` : ""}
      </span>
      <WriteOnly>
        <Button
          type="button"
          variant="outline"
          className="border-transparent"
          disabled={pending}
          onClick={() => save(() => retrySync(call.id), { loud: true })}
        >
          {pending ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <RefreshCw data-icon="inline-start" />
          )}
          Try again
        </Button>
      </WriteOnly>
    </div>
  );
}
