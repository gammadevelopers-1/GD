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
            <h1 className="font-display text-[1.75rem] leading-[1.05] font-semibold tracking-[-0.05em] break-words text-[#14171a] sm:text-[2rem]">
              Meeting with {call.name || "a lead"}
            </h1>
            <StatusPill call={call} now={now} />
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
          <ShareBrief
            kind="meeting"
            target={call.id}
            token={call.shareToken ?? null}
          />
          <Button
            asChild
            variant="admin-secondary"
            size="admin-lg"
            className="text-[13px]"
          >
            <Link href={`/sales/people/${call.personId}`}>
              <UserRound className="text-gd-green-edge size-4" />
              Person page
            </Link>
          </Button>
          {live && call.meetUrl ? (
            <Button
              asChild
              variant="admin-cta"
              size="admin-lg"
              data-button-fill
            >
              <a href={call.meetUrl} target="_blank" rel="noreferrer">
                <Video className="size-4" />
                <span className="button-fill-fx__label">Join Google Meet</span>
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
    <TabsList className="h-9 rounded-xl border border-black/[0.08] bg-white p-1">
      {(
        [
          ["context", "Context"],
          ["transcript", "Transcript"],
        ] as const
      ).map(([value, label]) => (
        <TabsTrigger
          key={value}
          value={value}
          className="data-[state=active]:bg-gd-panel-dark rounded-lg px-3.5 text-[13px] font-medium text-black/55 hover:text-black data-[state=active]:text-white data-[state=active]:shadow-none data-[state=active]:hover:text-white"
        >
          {label}
        </TabsTrigger>
      ))}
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

  const finish = (
    label: string,
    variant: "admin-cta" | "admin-ghost" = "admin-cta",
  ) => (
    <Button
      type="button"
      variant={variant}
      size="admin"
      disabled={pending}
      data-button-fill={variant === "admin-cta" ? true : undefined}
      onClick={() =>
        save(() => finishMeeting(call.id), {
          notice: "Meeting done",
          loud: true,
        })
      }
      className="text-[13px]!"
    >
      <CircleCheck className="size-4" />
      <span className="button-fill-fx__label">{label}</span>
    </Button>
  );
  const bookAgain = (
    <Button
      asChild
      variant="admin-secondary"
      size="admin"
      className="text-[13px]"
    >
      <Link href={`/sales/calendar?person=${call.personId}`}>
        <CalendarPlus className="size-3.5" />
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
        {finish("They joined after all", "admin-ghost")}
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
          variant="admin-secondary"
          size="admin"
          disabled={pending}
          onClick={() =>
            save(() => markNoShow(call.id), {
              notice: "Marked as no show",
              loud: true,
            })
          }
          className="text-[13px]! font-medium!"
        >
          <UserRoundX className="size-3.5" />
          No show
        </Button>
      </>
    );
  } else {
    text = "Coming up.";
    buttons = (
      <>
        <Button
          asChild
          variant="admin-secondary"
          size="admin"
          className="text-[13px]"
        >
          <Link
            href={`/sales/calendar?move=${call.id}&date=${dayKey(call.startsAt, "UTC")}`}
          >
            <CalendarClock className="size-3.5" />
            Reschedule
          </Link>
        </Button>
        <Button
          type="button"
          variant="admin-secondary"
          size="admin"
          onClick={() => setCancelling(true)}
          className="text-[13px]! font-medium!"
        >
          <CalendarX2 className="size-3.5" />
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
      <p className="text-[13px] text-black/65">{text}</p>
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
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-700/25 bg-amber-500/10 px-4 py-3 text-[12.5px] leading-5 text-amber-900">
      <span>
        This meeting is not in Google Calendar yet.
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
