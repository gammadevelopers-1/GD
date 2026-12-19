"use client";

import Link from "next/link";
import { useState } from "react";
import {
  CalendarPlus,
  Check,
  CircleCheck,
  Reply,
  Settings,
  Video,
} from "lucide-react";

import { logMessage } from "@/app/(admin)/sales/actions";
import { PushPrompt } from "@/components/admin/push-prompt";
import {
  Nothing,
  Panel,
  SalesHeading,
  TemperaturePill,
  LinkGroup,
} from "@/components/admin/sales/parts";
import { StageDialog } from "@/components/admin/sales/stage-dialog";
import { StepRow } from "@/components/admin/sales/steps";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import {
  addDays,
  dayKey,
  formatDateKey,
  formatTime,
} from "@/lib/booking/schedule";
import { dueLabel } from "@/lib/sales/status";
import type {
  Call,
  LeadCard,
  SalesOptions,
  Step,
  TodayData,
} from "@/lib/sales/types";
import { cn } from "@/lib/utils";

export function TodayScreen({
  data,
  options,
  everyone,
  canSetUp,
  now,
}: {
  data: TodayData;
  options: SalesOptions;
  everyone: boolean;
  canSetUp: boolean;
  now: number;
}) {
  const { today, settings, team } = options;
  const { timezone } = settings;
  const calls = data.meetings.filter(
    (call) => call.status === "booked" && new Date(call.endsAt).getTime() > now,
  );
  const days = [
    ...new Set(calls.map((call) => dayKey(call.startsAt, timezone))),
  ];
  const late = data.steps.filter((step) => step.dueOn && step.dueOn < today);
  const due = data.steps.filter((step) => step.dueOn === today);
  const soon = data.steps.filter((step) => step.dueOn && step.dueOn > today);
  const undated = data.steps.filter((step) => !step.dueOn);

  return (
    <div className="mx-auto max-w-[1280px]">
      <SalesHeading
        title="Today"
        note={
          <span className="text-muted-foreground text-sm">
            {formatDateKey(today, {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </span>
        }
      >
        <LinkGroup
          label="Whose work"
          items={[
            { href: "/sales", label: "Mine", active: !everyone },
            {
              href: "/sales?view=everyone",
              label: "Everyone",
              active: everyone,
            },
          ]}
        />
        <Button asChild size="lg">
          <Link href="/sales/calendar">
            <CalendarPlus data-icon="inline-start" />
            Book meeting
          </Link>
        </Button>
      </SalesHeading>

      <PushPrompt place="page" />

      {data.notesDue.length ? (
        <Panel
          title={
            <span className="text-destructive">Meetings to mark done</span>
          }
          className="bg-destructive/5 ring-destructive/25 mb-4"
        >
          <ul className="-my-1 divide-y divide-red-700/15">
            {data.notesDue.map((call) => (
              <li
                key={call.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5"
              >
                <CallText
                  call={call}
                  time={`${dueLabel(dayKey(call.startsAt, timezone), today)}, ${formatTime(call.startsAt, timezone)}`}
                />
                <Button asChild variant="outline" size="lg">
                  <Link href={`/sales/meetings/${call.id}`}>
                    <CircleCheck data-icon="inline-start" />
                    Open
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Panel title="Meetings">
            {calls.length ? (
              <div className="space-y-4">
                {days.map((day) => (
                  <div key={day}>
                    <DayLabel day={day} today={today} />
                    <ul className="divide-border divide-y">
                      {calls
                        .filter(
                          (call) => dayKey(call.startsAt, timezone) === day,
                        )
                        .map((call) => (
                          <li
                            key={call.id}
                            className="flex items-center justify-between gap-3 py-2.5"
                          >
                            <CallText
                              call={call}
                              time={formatTime(call.startsAt, timezone)}
                            />
                            <span className="flex shrink-0 items-center gap-2">
                              <TemperaturePill value={call.temperature} />
                              {call.meetUrl && day === today ? (
                                <Button asChild variant="outline">
                                  <a
                                    href={call.meetUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    <Video data-icon="inline-start" />
                                    Join
                                  </a>
                                </Button>
                              ) : null}
                            </span>
                          </li>
                        ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <Nothing>No meetings in the next 7 days.</Nothing>
            )}
          </Panel>
          <Messages
            leads={data.messages}
            total={data.messagesTotal}
            today={today}
            max={settings.maxMessages}
          />
        </div>

        <Panel
          title="Follow ups and action items"
          action={
            canSetUp ? (
              <Button
                asChild
                variant="ghost"
                size="icon-sm"
                title="Follow up days"
              >
                <Link href="/settings?tab=google" aria-label="Follow up days">
                  <Settings />
                </Link>
              </Button>
            ) : null
          }
        >
          {data.steps.length ? (
            <div className="space-y-5">
              <StepGroup
                label="Overdue"
                tone="danger"
                steps={late}
                today={today}
                team={team}
              />
              <StepGroup label="Today" steps={due} today={today} team={team} />
              <StepGroup
                label="Next 7 days"
                steps={soon}
                today={today}
                team={team}
              />
              <StepGroup
                label="No date"
                steps={undated}
                today={today}
                team={team}
              />
            </div>
          ) : (
            <Nothing>Nothing to follow up.</Nothing>
          )}
        </Panel>
      </div>
    </div>
  );
}

function DayLabel({ day, today }: { day: string; today: string }) {
  const near = day === today || day === addDays(today, 1);
  const name = near
    ? dueLabel(day, today)
    : formatDateKey(day, { weekday: "long", day: "numeric", month: "short" });
  return (
    <p className="text-muted-foreground text-xs font-medium first-letter:uppercase">
      {name}
    </p>
  );
}

function CallText({ call, time }: { call: Call; time: string }) {
  return (
    <div className="min-w-0">
      <Link
        href={`/sales/meetings/${call.id}`}
        className="focus-visible:ring-ring/50 block truncate rounded text-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        {call.name || "No name"}
      </Link>
      <p className="text-muted-foreground truncate text-xs tabular-nums first-letter:uppercase">
        {[time, call.company].filter(Boolean).join(", ")}
      </p>
    </div>
  );
}

function StepGroup({
  label,
  tone,
  steps,
  today,
  team,
}: {
  label: string;
  tone?: "danger";
  steps: Step[];
  today: string;
  team: SalesOptions["team"];
}) {
  if (!steps.length) return null;
  return (
    <section>
      <h3
        className={cn(
          "text-xs font-medium",
          tone ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {label} <span className="tabular-nums">({steps.length})</span>
      </h3>
      <ul className="divide-border divide-y">
        {steps.map((step) => (
          <li key={step.id}>
            <StepRow step={step} today={today} team={team} showPerson />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Messages({
  leads,
  total,
  today,
  max,
}: {
  leads: LeadCard[];
  total: number;
  today: string;
  max: number;
}) {
  const [replied, setReplied] = useState<LeadCard | null>(null);
  return (
    <Panel
      title="LinkedIn messages to send"
      action={
        total ? (
          <span className="text-muted-foreground text-xs tabular-nums">
            {total.toLocaleString("en-US")}
          </span>
        ) : null
      }
    >
      {leads.length ? (
        <ul className="divide-border -my-1 divide-y">
          {leads.map((lead) => (
            <MessageRow
              key={lead.id}
              lead={lead}
              today={today}
              max={max}
              onReplied={() => setReplied(lead)}
            />
          ))}
        </ul>
      ) : (
        <Nothing>No messages due.</Nothing>
      )}
      <StageDialog
        lead={replied}
        stage={replied ? "replied" : null}
        onClose={() => setReplied(null)}
      />
    </Panel>
  );
}

function MessageRow({
  lead,
  today,
  max,
  onReplied,
}: {
  lead: LeadCard;
  today: string;
  max: number;
  onReplied: () => void;
}) {
  const { pending, save } = useSave();
  const next = lead.messageNumber + 1;
  const late = Boolean(lead.nextMessageOn && lead.nextMessageOn < today);
  return (
    <li
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5",
        pending && "opacity-60",
      )}
    >
      <div className="min-w-0">
        <Link
          href={`/sales/people/${lead.id}`}
          className="focus-visible:ring-ring/50 block truncate rounded text-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
        >
          {lead.fullName || "No name"}
        </Link>
        <p className="text-muted-foreground text-xs tabular-nums">
          Message {next} of {max},{" "}
          <span className={cn(late && "text-destructive font-semibold")}>
            {lead.nextMessageOn ? dueLabel(lead.nextMessageOn, today) : ""}
          </span>
        </p>
      </div>
      <span className="flex gap-1.5">
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={onReplied}
        >
          <Reply data-icon="inline-start" />
          Replied
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() =>
            save(
              () =>
                logMessage(lead.id, {
                  direction: "sent",
                  body: "",
                  date: today,
                }),
              { notice: `Message ${next} logged`, loud: true },
            )
          }
        >
          <Check data-icon="inline-start" />
          Sent
        </Button>
      </span>
    </li>
  );
}
