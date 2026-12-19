"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import {
  CalendarClock,
  CalendarPlus,
  CalendarX2,
  CircleCheck,
  RefreshCw,
  UserRound,
  UserRoundX,
  Video,
} from "lucide-react";

import {
  finishMeeting,
  markNoShow,
  retrySync,
  saveBrief,
  saveTranscript,
} from "@/app/(admin)/sales/actions";
import { CancelDialog } from "@/components/admin/sales/cancel-dialog";
import { DocBox } from "@/components/admin/sales/doc-box";
import { ShareBrief } from "@/components/admin/sales/share-brief";
import { Crumbs, KindHeader, Panel } from "@/components/admin/sales/parts";
import { StageControls } from "@/components/admin/sales/stage-controls";
import { ActionItems } from "@/components/admin/sales/steps";
import { useSave } from "@/components/admin/sales/use-save";
import { StatusPill } from "@/components/admin/sales/week-view";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert } from "@/components/ui/alert";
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
import type { Call, CallPage, SalesOptions } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const BOX = "h-[70dvh] min-h-[28rem]";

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

  return (
    <div className="mx-auto max-w-[1280px]">
      <Crumbs
        items={[
          { label: "Sales", href: "/sales" },
          { label: "Calendar", href: "/sales/calendar" },
          { label: call.name || "No name" },
        ]}
      />

      <KindHeader kind="meeting">
        <div className="min-w-0 flex-1 basis-60">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="min-w-0 text-2xl font-semibold tracking-tight break-words tabular-nums">
              Meeting with {call.name || "a lead"}
            </h1>
            <StatusPill call={call} now={now} />
          </div>
          <p className="text-muted-foreground mt-2 flex flex-wrap gap-x-2 gap-y-1 text-sm tabular-nums">
            {roleAtCompany(call.context) ? (
              <>
                <span>{roleAtCompany(call.context)}</span>
                <span>·</span>
              </>
            ) : null}
            <span className="text-foreground font-medium">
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
          <ShareBrief
            kind="meeting"
            target={call.id}
            token={call.shareToken ?? null}
          />
          <Button asChild variant="outline" size="lg">
            <Link href={`/sales/people/${call.personId}`}>
              <UserRound className="text-gd-green-edge size-4" />
              Person page
            </Link>
          </Button>
          {live && call.meetUrl ? (
            <Button asChild size="lg">
              <a href={call.meetUrl} target="_blank" rel="noreferrer">
                <Video data-icon="inline-start" />
                Join Google Meet
              </a>
            </Button>
          ) : null}
        </div>
      </KindHeader>

      {live ? (
        <SyncNotice call={call} connected={Boolean(options.google)} />
      ) : null}

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <MeetingDocs page={page} options={options} started={started} />

        <div className="space-y-4 max-lg:order-first">
          <MeetingStatus call={call} started={started} ended={ended} />
          {cancelled ? null : (
            <ActionItems
              steps={steps}
              personId={call.personId}
              meetingId={call.id}
              team={team}
              today={today}
            />
          )}
          <Panel title="Lead">
            <div className="flex flex-wrap gap-2">
              <StageControls person={person} />
            </div>
          </Panel>
        </div>
      </div>
    </div>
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
    started && !cancelled ? "transcript" : "context",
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
      personId={person.id}
      placeholder="Who they are, what was said on LinkedIn and what to talk about"
      onSave={(doc) => saveBrief(call.id, doc)}
      className={BOX}
    />
  );
  if (cancelled) return context;

  return (
    <Tabs ref={box} value={tab} onValueChange={pick} className="min-w-0 gap-0">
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
          title="Transcript"
          heading={tab === "transcript" ? <DocTabs /> : null}
          initial={readLongDoc(transcript)}
          personId={person.id}
          meetingId={call.id}
          placeholder="Paste the Kutshot transcript here. You can drop files too."
          onSave={(doc) => saveTranscript(call.id, doc)}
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

function MeetingStatus({
  call,
  started,
  ended,
}: {
  call: Call;
  started: boolean;
  ended: boolean;
}) {
  const [cancelling, setCancelling] = useState(false);
  const { pending, save } = useSave();
  const router = useRouter();

  const finish = (label: string, variant: "default" | "ghost" = "default") => (
    <Button
      type="button"
      variant={variant}
      size="lg"
      disabled={pending}
      onClick={() =>
        save(() => finishMeeting(call.id), {
          notice: "Meeting done",
          loud: true,
        })
      }
    >
      <CircleCheck data-icon="inline-start" />
      {label}
    </Button>
  );
  const bookAgain = (
    <Button asChild variant="outline" size="lg">
      <Link href={`/sales/calendar?person=${call.personId}`}>
        <CalendarPlus data-icon="inline-start" />
        Book a new time
      </Link>
    </Button>
  );

  let text: string;
  let buttons: React.ReactNode;
  if (call.status === "done") {
    text = call.savedBy ? `Done, marked by ${call.savedBy}.` : "Done.";
    buttons = null;
  } else if (call.status === "no_show") {
    text = "They did not join.";
    buttons = (
      <>
        {bookAgain}
        {finish("They joined after all", "ghost")}
      </>
    );
  } else if (call.status === "cancelled") {
    text = call.cancelReason ?? "This meeting was cancelled.";
    buttons = bookAgain;
  } else if (started) {
    text = ended ? "Was the meeting held?" : "Happening now.";
    buttons = (
      <>
        {finish("Meeting done")}
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={pending}
          onClick={() =>
            save(() => markNoShow(call.id), {
              notice: "Marked as no show",
              loud: true,
            })
          }
        >
          <UserRoundX data-icon="inline-start" />
          No show
        </Button>
      </>
    );
  } else {
    text = "Coming up.";
    buttons = (
      <>
        <Button asChild variant="outline" size="lg">
          <Link
            href={`/sales/calendar?move=${call.id}&date=${dayKey(call.startsAt, "UTC")}`}
          >
            <CalendarClock data-icon="inline-start" />
            Reschedule
          </Link>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => setCancelling(true)}
        >
          <CalendarX2 data-icon="inline-start" />
          Cancel meeting
        </Button>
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
    <Panel title="Meeting">
      <p className="text-foreground text-sm">{text}</p>
      {buttons ? (
        <div
          className={cn("mt-3 flex flex-wrap gap-2", pending && "opacity-60")}
        >
          {buttons}
        </div>
      ) : null}
    </Panel>
  );
}

function SyncNotice({ call, connected }: { call: Call; connected: boolean }) {
  const { pending, save } = useSave();
  if (call.syncState === "synced" || !connected) return null;
  return (
    <Alert className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <span>
        This meeting is not in Google Calendar yet.
        {call.syncError ? ` ${call.syncError}` : ""}
      </span>
      <Button
        type="button"
        variant="outline"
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
    </Alert>
  );
}
