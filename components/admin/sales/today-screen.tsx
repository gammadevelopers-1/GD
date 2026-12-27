"use client";

import { useOptimistic, useState } from "react";
import {
  CalendarPlus,
  Check,
  ExternalLink,
  Settings,
  Video,
} from "lucide-react";

import { useTab, WriteOnly } from "@/components/admin/can-change";
import {
  finishMeeting,
  logMessage,
  markNoShow,
} from "@/app/(admin)/sales/actions";
import { HoverLink, WaitIcon } from "@/components/admin/link-wait";
import { PushPrompt } from "@/components/admin/push-prompt";
import { LinkGroup, WaitArea } from "@/components/admin/sales/nav";
import {
  MEETING_TINT,
  Nothing,
  ON_TINT,
  Panel,
  profileTint,
  RING,
  SalesHeading,
} from "@/components/admin/sales/parts";
import { TodayBodySkeleton } from "@/components/admin/sales/skeletons";
import { StageDialog } from "@/components/admin/sales/stage-dialog";
import { StepRow } from "@/components/admin/sales/steps";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  addDays,
  dayKey,
  formatDateKey,
  formatTime,
} from "@/lib/booking/schedule";
import { cleanLinkedin } from "@/lib/sales/linkedin";
import { dueLabel, untilLabel } from "@/lib/sales/status";
import type {
  Call,
  LeadCard,
  SalesOptions,
  Step,
  TodayData,
} from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const PATH = "/sales";
const FEW = 8;

const NAME = cn(
  "block truncate rounded text-[15px] leading-5 font-medium underline-offset-4 hover:underline",
  RING,
);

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
  const calendar = useTab("sales_calendar");
  const calls = data.meetings.filter(
    (call) => call.status === "booked" && new Date(call.endsAt).getTime() > now,
  );
  const next =
    calls.find((call) => dayKey(call.startsAt, timezone) === today) ?? null;

  return (
    <div className="mx-auto max-w-6xl">
      <SalesHeading
        title="Today"
        below={formatDateKey(today, {
          weekday: "long",
          day: "numeric",
          month: "long",
        })}
      >
        <LinkGroup
          label="Whose work"
          items={[
            { href: PATH, label: "Mine", active: !everyone },
            {
              href: `${PATH}?view=everyone`,
              label: "Everyone",
              active: everyone,
            },
          ]}
        />
        {calendar.change ? (
          <Button asChild variant="admin-cta" size="lg">
            <HoverLink href="/sales/calendar" mark={false}>
              <WaitIcon icon={CalendarPlus} data-icon="inline-start" />
              Book meeting
            </HoverLink>
          </Button>
        ) : null}
      </SalesHeading>

      <PushPrompt place="page" />

      <WaitArea path={PATH} fallback={<TodayBodySkeleton />}>
        {data.notesDue.length || next ? (
          <ul className="mb-7 space-y-2">
            {data.notesDue.map((call) => (
              <EndedMeeting
                key={call.id}
                call={call}
                today={today}
                timezone={timezone}
              />
            ))}
            {next ? (
              <NextMeeting call={next} now={now} timezone={timezone} />
            ) : null}
          </ul>
        ) : null}

        <div className="grid items-start gap-x-8 gap-y-7 lg:grid-cols-[minmax(0,1fr)_21.5rem]">
          <div className="min-w-0 space-y-8">
            <Messages
              leads={data.messages}
              total={data.messagesTotal}
              options={options}
            />
            <ToDo
              steps={data.steps}
              today={today}
              team={team}
              canSetUp={canSetUp}
            />
          </div>
          <Upcoming calls={calls} today={today} timezone={timezone} />
        </div>
      </WaitArea>
    </div>
  );
}

function Section({
  title,
  count,
  action,
  children,
}: {
  title: string;
  count: number;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="mb-3 flex min-h-8 items-center gap-2">
        <h2 className="text-base leading-6 font-semibold tracking-[-0.01em]">
          {title}
        </h2>
        {count ? (
          <span className="text-muted-foreground text-[15px] tabular-nums">
            {count.toLocaleString("en-US")}
          </span>
        ) : null}
        {action ? <span className="ml-auto">{action}</span> : null}
      </div>
      {children}
    </section>
  );
}

function Band({
  call,
  when,
  className,
  children,
}: {
  call: Call;
  when: string;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <li
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl px-5 py-4",
        className,
      )}
    >
      <div className="min-w-0">
        <HoverLink
          href={`/sales/meetings/${call.id}`}
          className={cn(NAME, "text-lg leading-6 font-semibold")}
        >
          {call.name || "No name"}
        </HoverLink>
        <p className="text-muted-foreground text-sm tabular-nums first-letter:uppercase">
          {[when, call.company].filter(Boolean).join(", ")}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </li>
  );
}

function EndedMeeting({
  call,
  today,
  timezone,
}: {
  call: Call;
  today: string;
  timezone: string;
}) {
  const { pending, save } = useSave();
  const [pressed, setPressed] = useState<"held" | "no_show" | null>(null);
  const answer = (kind: "held" | "no_show") => {
    setPressed(kind);
    save(() => (kind === "held" ? finishMeeting : markNoShow)(call.id), {
      notice: kind === "held" ? "Meeting done" : "Moved to Reschedule meeting",
      loud: true,
    });
  };
  return (
    <Band
      call={call}
      when={`${dueLabel(dayKey(call.startsAt, timezone), today)}, ${formatTime(call.startsAt, timezone)}`}
      className="bg-bad-faint"
    >
      <span className="text-destructive mr-1 text-[15px] font-medium max-sm:w-full">
        Was the meeting held?
      </span>
      <WriteOnly>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className={ON_TINT}
          disabled={pending}
          onClick={() => answer("no_show")}
        >
          {pending && pressed === "no_show" ? (
            <Spinner data-icon="inline-start" />
          ) : null}
          Didn&apos;t happen
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className={ON_TINT}
          disabled={pending}
          onClick={() => answer("held")}
        >
          {pending && pressed === "held" ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <Check data-icon="inline-start" />
          )}
          Meeting done
        </Button>
      </WriteOnly>
    </Band>
  );
}

function NextMeeting({
  call,
  now,
  timezone,
}: {
  call: Call;
  now: number;
  timezone: string;
}) {
  return (
    <Band
      call={call}
      when={`Meeting at ${formatTime(call.startsAt, timezone)}`}
      className={MEETING_TINT}
    >
      <span className="mr-1 text-[15px] font-medium">
        {untilLabel(call.startsAt, now, timezone)}
      </span>
      <Button asChild variant="outline" size="lg" className={ON_TINT}>
        <HoverLink href={`/sales/meetings/${call.id}`}>Open</HoverLink>
      </Button>
      {call.meetUrl ? (
        <Button asChild variant="outline" size="lg" className={ON_TINT}>
          <a href={call.meetUrl} target="_blank" rel="noreferrer">
            <Video data-icon="inline-start" />
            Join
          </a>
        </Button>
      ) : null}
    </Band>
  );
}

function Upcoming({
  calls,
  today,
  timezone,
}: {
  calls: Call[];
  today: string;
  timezone: string;
}) {
  const days = [
    ...new Set(calls.map((call) => dayKey(call.startsAt, timezone))),
  ];
  const dayName = (day: string) =>
    day === today || day === addDays(today, 1)
      ? dueLabel(day, today)
      : formatDateKey(day, { weekday: "long", day: "numeric", month: "short" });
  return (
    <Panel soft title="Meetings, next 7 days">
      {calls.length ? (
        <div className="space-y-4">
          {days.map((day) => (
            <div key={day}>
              <p className="text-muted-foreground mb-1 text-[13px] first-letter:uppercase">
                {dayName(day)}
              </p>
              <ul className="-mx-2">
                {calls
                  .filter((call) => dayKey(call.startsAt, timezone) === day)
                  .map((call) => (
                    <li key={call.id}>
                      <HoverLink
                        href={`/sales/meetings/${call.id}`}
                        mark={false}
                        className={cn(
                          "flex items-baseline gap-3 rounded-lg px-2 py-1.5 transition-colors duration-150 hover:bg-white",
                          RING,
                        )}
                      >
                        <span className="w-16 shrink-0 text-[13px] tabular-nums">
                          {formatTime(call.startsAt, timezone)}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">
                            {call.name || "No name"}
                          </span>
                          <span className="text-muted-foreground block truncate text-[13px]">
                            {call.company}
                          </span>
                        </span>
                      </HoverLink>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <Nothing>None booked.</Nothing>
      )}
    </Panel>
  );
}

function ToDo({
  steps,
  today,
  team,
  canSetUp,
}: {
  steps: Step[];
  today: string;
  team: SalesOptions["team"];
  canSetUp: boolean;
}) {
  const groups = [
    {
      label: "Overdue",
      steps: steps.filter((step) => step.dueOn && step.dueOn < today),
    },
    { label: "Today", steps: steps.filter((step) => step.dueOn === today) },
    {
      label: "Next 7 days",
      steps: steps.filter((step) => step.dueOn && step.dueOn > today),
    },
    { label: "No date", steps: steps.filter((step) => !step.dueOn) },
  ].filter((group) => group.steps.length);

  return (
    <Section
      title="Follow ups and action items"
      count={steps.length}
      action={
        canSetUp ? (
          <Button asChild variant="ghost" size="icon" title="Follow up days">
            <HoverLink
              href="/settings?tab=follow-ups"
              aria-label="Follow up days"
              mark={false}
            >
              <WaitIcon icon={Settings} />
            </HoverLink>
          </Button>
        ) : null
      }
    >
      {groups.length ? (
        <div className="space-y-5">
          {groups.map((group) => (
            <div key={group.label}>
              <h3
                className={cn(
                  "text-[13px]",
                  group.label === "Overdue"
                    ? "text-destructive font-medium"
                    : "text-muted-foreground",
                )}
              >
                {group.label}
              </h3>
              <ul className="divide-border divide-y">
                {group.steps.map((step) => (
                  <li key={step.id}>
                    <StepRow step={step} today={today} team={team} showPerson />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <Nothing>Nothing to follow up.</Nothing>
      )}
    </Section>
  );
}

function Messages({
  leads,
  total,
  options,
}: {
  leads: LeadCard[];
  total: number;
  options: SalesOptions;
}) {
  const [replied, setReplied] = useState<LeadCard | null>(null);
  const [all, setAll] = useState(false);
  const [sent, markSent] = useOptimistic<string[], string>([], (ids, id) => [
    ...ids,
    id,
  ]);
  const left = leads.filter((lead) => !sent.includes(lead.id));
  const shown = all ? left : left.slice(0, FEW);

  return (
    <Section title="LinkedIn messages to send" count={total - sent.length}>
      {left.length ? (
        <>
          <ul className="space-y-1.5">
            {shown.map((lead) => (
              <MessageRow
                key={lead.id}
                lead={lead}
                options={options}
                onSent={() => markSent(lead.id)}
                onReplied={() => setReplied(lead)}
              />
            ))}
          </ul>
          {left.length > shown.length ? (
            <Button
              type="button"
              variant="ghost"
              size="lg"
              className="mt-2"
              onClick={() => setAll(true)}
            >
              Show {left.length - shown.length} more
            </Button>
          ) : null}
        </>
      ) : (
        <Nothing>No messages due.</Nothing>
      )}
      <StageDialog
        lead={replied}
        stage={replied ? "replied" : null}
        onClose={() => setReplied(null)}
      />
    </Section>
  );
}

function MessageRow({
  lead,
  options,
  onSent,
  onReplied,
}: {
  lead: LeadCard;
  options: SalesOptions;
  onSent: () => void;
  onReplied: () => void;
}) {
  const { today, settings, profiles } = options;
  const { pending, save } = useSave();
  const number = lead.messageNumber + 1;
  const late = Boolean(lead.nextMessageOn && lead.nextMessageOn < today);
  const profile = profiles.find((item) => item.name === lead.profile);
  const link = cleanLinkedin(lead.linkedinUrl);
  return (
    <li
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-2xl px-4 py-3",
        profile ? profileTint(profile.color) : "bg-muted",
      )}
    >
      <div className="min-w-0 flex-1 basis-48">
        <HoverLink href={`/sales/people/${lead.id}`} className={NAME}>
          {lead.fullName || "No name"}
        </HoverLink>
        <p className="text-muted-foreground truncate text-[13px] leading-5 tabular-nums">
          Message {number} of {settings.maxMessages}
          {lead.nextMessageOn ? (
            <span className={cn(late && "text-destructive font-medium")}>
              , due {dueLabel(lead.nextMessageOn, today)}
            </span>
          ) : null}
        </p>
      </div>
      <span className="flex flex-wrap gap-1.5">
        {link ? (
          <Button
            asChild
            variant="ghost"
            size="icon-lg"
            className="hover:bg-white"
          >
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${lead.fullName || "this lead"} on LinkedIn`}
              title="Open LinkedIn profile"
            >
              <ExternalLink />
            </a>
          </Button>
        ) : null}
        <WriteOnly>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className={ON_TINT}
            disabled={pending}
            onClick={onReplied}
          >
            They replied
          </Button>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className={ON_TINT}
            disabled={pending}
            onClick={() =>
              save(
                () =>
                  logMessage(lead.id, {
                    direction: "sent",
                    body: "",
                    date: today,
                  }),
                {
                  soon: onSent,
                  notice: `Message ${number} sent`,
                  loud: true,
                },
              )
            }
          >
            <Check data-icon="inline-start" />
            Sent
          </Button>
        </WriteOnly>
      </span>
    </li>
  );
}
