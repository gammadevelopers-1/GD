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
          <span className="text-[13px] text-black/55">
            {formatDateKey(today, {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </span>
        }
      >
        <div
          role="group"
          aria-label="Whose work"
          className="flex rounded-xl border border-black/[0.08] bg-white p-1"
        >
          {(
            [
              ["/sales", "Mine", !everyone],
              ["/sales?view=everyone", "Everyone", everyone],
            ] as const
          ).map(([href, label, active]) => (
            <Button
              key={label}
              asChild
              variant="bare"
              size="none"
              className={cn(
                "focus-visible:ring-gd-green/40 h-7 rounded-lg px-3 text-[12.5px] focus-visible:ring-2",
                active
                  ? "bg-gd-panel-dark font-semibold text-white"
                  : "text-black/60 hover:text-black",
              )}
            >
              <Link href={href} aria-current={active ? "page" : undefined}>
                {label}
              </Link>
            </Button>
          ))}
        </div>
        <Button asChild variant="admin-cta" size="admin-lg" data-button-fill>
          <Link href="/sales/calendar">
            <CalendarPlus className="size-4" />
            <span className="button-fill-fx__label">Book meeting</span>
          </Link>
        </Button>
      </SalesHeading>

      <PushPrompt place="page" />

      {data.notesDue.length ? (
        <section className="mb-4 rounded-[20px] border border-red-700/25 bg-red-600/[0.06] p-4 sm:p-5">
          <h2 className="text-[14px] font-semibold tracking-[-0.02em] text-red-800">
            Meetings to mark done
          </h2>
          <ul className="mt-2 divide-y divide-red-700/15">
            {data.notesDue.map((call) => (
              <li
                key={call.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5"
              >
                <CallText
                  call={call}
                  time={`${dueLabel(dayKey(call.startsAt, timezone), today)}, ${formatTime(call.startsAt, timezone)}`}
                />
                <Button
                  asChild
                  variant="admin-secondary"
                  size="admin"
                  className="text-[13px]"
                >
                  <Link href={`/sales/meetings/${call.id}`}>
                    <CircleCheck className="size-3.5" />
                    Open
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Panel title="Meetings">
            {calls.length ? (
              <div className="space-y-4">
                {days.map((day) => (
                  <div key={day}>
                    <DayLabel day={day} today={today} />
                    <ul className="divide-y divide-black/[0.06]">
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
                                <Button
                                  asChild
                                  variant="admin-secondary"
                                  size="admin-sm"
                                  className="text-xs"
                                >
                                  <a
                                    href={call.meetUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    <Video className="size-3.5" />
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
                variant="admin-icon"
                size="none"
                title="Follow up days"
              >
                <Link href="/settings?tab=google" aria-label="Follow up days">
                  <Settings className="size-4" />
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
    <p className="text-[12px] font-medium text-black/55 first-letter:uppercase">
      {name}
    </p>
  );
}

function CallText({ call, time }: { call: Call; time: string }) {
  return (
    <div className="min-w-0">
      <Link
        href={`/sales/meetings/${call.id}`}
        className="focus-visible:ring-gd-green/40 block truncate rounded text-[13px] font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
      >
        {call.name || "No name"}
      </Link>
      <p className="truncate text-[12px] text-black/55 tabular-nums first-letter:uppercase">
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
          "text-[12px] font-medium",
          tone ? "text-red-700" : "text-black/55",
        )}
      >
        {label} <span className="tabular-nums">({steps.length})</span>
      </h3>
      <ul className="divide-y divide-black/[0.06]">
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
          <span className="text-[12px] text-black/55 tabular-nums">
            {total.toLocaleString("en-US")}
          </span>
        ) : null
      }
    >
      {leads.length ? (
        <ul className="-my-1 divide-y divide-black/[0.06]">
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
          className="focus-visible:ring-gd-green/40 block truncate rounded text-[13px] font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
        >
          {lead.fullName || "No name"}
        </Link>
        <p className="text-[12px] text-black/55 tabular-nums">
          Message {next} of {max},{" "}
          <span className={cn(late && "font-semibold text-red-700")}>
            {lead.nextMessageOn ? dueLabel(lead.nextMessageOn, today) : ""}
          </span>
        </p>
      </div>
      <span className="flex gap-1.5">
        <Button
          type="button"
          variant="admin-secondary"
          size="admin-sm"
          disabled={pending}
          onClick={onReplied}
          className="text-xs! font-medium!"
        >
          <Reply className="size-3.5" />
          Replied
        </Button>
        <Button
          type="button"
          variant="admin-secondary"
          size="admin-sm"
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
          className="text-xs! font-medium!"
        >
          <Check className="size-3.5" />
          Sent
        </Button>
      </span>
    </li>
  );
}
