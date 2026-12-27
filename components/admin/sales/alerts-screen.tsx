"use client";

import { useOptimistic, useState } from "react";
import {
  CalendarClock,
  CalendarPlus,
  Check,
  CircleCheck,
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
import { Light } from "@/components/admin/sales/meeting-light";
import {
  Blank,
  MEETING_TINT,
  Nothing,
  ON_TINT,
  Panel,
  profileTint,
  RING,
  SalesHeading,
} from "@/components/admin/sales/parts";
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
import { dueLabel, STEP_LABEL, untilLabel } from "@/lib/sales/status";
import type {
  Call,
  LeadCard,
  SalesOptions,
  Step,
  TodayData,
} from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const FEW = 5;

const NAME = cn(
  "block truncate rounded text-[15px] leading-5 font-medium underline-offset-4 hover:underline",
  RING,
);

export function AlertsScreen({
  data,
  options,
  me,
  everyone,
  canSetUp,
  now,
}: {
  data: TodayData;
  options: SalesOptions;
  me: string;
  // The Super Admin sees everyone's, so each row says whose it is.
  everyone: boolean;
  canSetUp: boolean;
  now: number;
}) {
  const { today, settings, team } = options;
  const { timezone } = settings;
  const calendar = useTab("sales_calendar");
  const { notesDue, reschedule, steps } = data;
  const calls = data.meetings.filter(
    (call) => call.status === "booked" && new Date(call.endsAt).getTime() > now,
  );
  const isToday = (call: Call) => dayKey(call.startsAt, timezone) === today;
  const todays = calls.filter(isToday);
  const overdue = steps.filter((step) => step.dueOn && step.dueOn < today);
  const dueToday = steps.filter((step) => step.dueOn === today);
  const undated = steps.filter((step) => !step.dueOn);
  const missed = notesDue.length + reschedule.length + overdue.length;
  const clear =
    !todays.length &&
    !dueToday.length &&
    !missed &&
    !undated.length &&
    !data.messagesTotal;
  const row = { today, team };
  const myName = team.find((member) => member.id === me)?.name;
  const hostOf = (call: Call) =>
    everyone || call.host !== myName ? call.host : null;

  return (
    <div className="mx-auto max-w-6xl">
      <SalesHeading
        title="Alerts"
        below={formatDateKey(today, {
          weekday: "long",
          day: "numeric",
          month: "long",
        })}
      >
        {canSetUp ? (
          <Button asChild variant="ghost" size="icon-lg" title="Follow up days">
            <HoverLink
              href="/settings?tab=follow-ups"
              aria-label="Follow up days"
              mark={false}
            >
              <WaitIcon icon={Settings} />
            </HoverLink>
          </Button>
        ) : null}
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

      <div className="grid items-start gap-x-8 gap-y-8 lg:grid-cols-[minmax(0,1fr)_21.5rem]">
        <div className="min-w-0 space-y-8">
          {todays.length || dueToday.length ? (
            <Section title="Today" count={todays.length + dueToday.length}>
              {todays.length ? (
                <ul className="space-y-2">
                  {todays.map((call) => (
                    <TodayMeeting
                      key={call.id}
                      call={call}
                      host={hostOf(call)}
                      now={now}
                      timezone={timezone}
                    />
                  ))}
                </ul>
              ) : null}
              <Steps steps={dueToday} {...row} />
            </Section>
          ) : null}

          {missed ? (
            <Section title="Missed" count={missed} late>
              {notesDue.length || reschedule.length ? (
                <ul className="space-y-2">
                  {notesDue.map((call) => (
                    <EndedMeeting
                      key={call.id}
                      call={call}
                      host={hostOf(call)}
                      today={today}
                      timezone={timezone}
                    />
                  ))}
                  <Few items={reschedule}>
                    {(lead) => (
                      <MissedMeeting
                        key={lead.id}
                        lead={lead}
                        owner={everyone ? lead.owner : null}
                        today={today}
                        timezone={timezone}
                      />
                    )}
                  </Few>
                </ul>
              ) : null}
              <Steps steps={overdue} {...row} />
            </Section>
          ) : null}

          {data.messagesTotal ? (
            <Messages
              leads={data.messages}
              total={data.messagesTotal}
              options={options}
            />
          ) : null}

          {undated.length ? (
            <Section title="No date" count={undated.length}>
              <Steps steps={undated} {...row} />
            </Section>
          ) : null}

          {clear ? (
            <Blank
              icon={CircleCheck}
              title="Nothing waiting"
              text="No meetings or follow ups for today, and nothing missed."
            />
          ) : null}
        </div>
        <ComingUp
          calls={calls.filter((call) => !isToday(call))}
          steps={steps.filter((step) => step.dueOn && step.dueOn > today)}
          today={today}
          timezone={timezone}
        />
      </div>
    </div>
  );
}

function Section({
  title,
  count,
  late,
  children,
}: {
  title: string;
  count: number;
  late?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-3 flex items-center gap-2 text-base leading-6 font-semibold tracking-[-0.01em]">
        {title}
        <span
          className={cn(
            "text-[15px] font-normal tabular-nums",
            late ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {count.toLocaleString("en-US")}
        </span>
      </h2>
      {children}
    </section>
  );
}

function Few<T>({
  items,
  children,
}: {
  items: T[];
  children: (item: T) => React.ReactNode;
}) {
  const [all, setAll] = useState(false);
  const left = items.length - FEW;
  return (
    <>
      {(all ? items : items.slice(0, FEW)).map(children)}
      {!all && left > 0 ? (
        <li>
          <Button
            type="button"
            variant="ghost"
            size="lg"
            onClick={() => setAll(true)}
          >
            Show {left} more
          </Button>
        </li>
      ) : null}
    </>
  );
}

function Steps({
  steps,
  today,
  team,
}: {
  steps: Step[];
  today: string;
  team: SalesOptions["team"];
}) {
  if (!steps.length) return null;
  return (
    <ul className="divide-border mt-1 divide-y">
      <Few items={steps}>
        {(step) => (
          <li key={step.id}>
            <StepRow step={step} today={today} team={team} showPerson />
          </li>
        )}
      </Few>
    </ul>
  );
}

function Band({
  href,
  name,
  line,
  light,
  className,
  children,
}: {
  href: string;
  name: string;
  line: (string | null)[];
  light?: boolean;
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
        <div className="flex min-w-0 items-center gap-2.5">
          {light ? <Light /> : null}
          <HoverLink
            href={href}
            className={cn(NAME, "text-lg leading-6 font-semibold")}
          >
            {name || "No name"}
          </HoverLink>
        </div>
        <p className="text-muted-foreground text-sm tabular-nums first-letter:uppercase">
          {line.filter(Boolean).join(", ")}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </li>
  );
}

const hostedBy = (host: string | null) => (host ? `with ${host}` : null);

function TodayMeeting({
  call,
  host,
  now,
  timezone,
}: {
  call: Call;
  host: string | null;
  now: number;
  timezone: string;
}) {
  return (
    <Band
      href={`/sales/meetings/${call.id}`}
      name={call.name}
      line={[
        `Meeting at ${formatTime(call.startsAt, timezone)}`,
        call.company,
        hostedBy(host),
      ]}
      light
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
          <a href={call.meetUrl} target="_blank" rel="noopener noreferrer">
            <Video data-icon="inline-start" />
            Join
          </a>
        </Button>
      ) : null}
    </Band>
  );
}

function EndedMeeting({
  call,
  host,
  today,
  timezone,
}: {
  call: Call;
  host: string | null;
  today: string;
  timezone: string;
}) {
  const { pending, save } = useSave();
  const [pressed, setPressed] = useState<"held" | "no_show" | null>(null);
  const answer = (kind: "held" | "no_show") => {
    setPressed(kind);
    save(() => (kind === "held" ? finishMeeting : markNoShow)(call.id), {
      notice:
        kind === "held"
          ? "Meeting done, added to Warm leads"
          : "Moved to Reschedule meeting",
      loud: true,
    });
  };
  return (
    <Band
      href={`/sales/meetings/${call.id}`}
      name={call.name}
      line={[
        `${dueLabel(dayKey(call.startsAt, timezone), today)}, ${formatTime(call.startsAt, timezone)}`,
        call.company,
        hostedBy(host),
      ]}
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

function MissedMeeting({
  lead,
  owner,
  today,
  timezone,
}: {
  lead: TodayData["reschedule"][number];
  owner: string | null;
  today: string;
  timezone: string;
}) {
  const calendar = useTab("sales_calendar");
  return (
    <Band
      href={`/sales/people/${lead.id}`}
      name={lead.fullName}
      line={[
        lead.missedAt
          ? `Missed ${dueLabel(dayKey(lead.missedAt, timezone), today)}, ${formatTime(lead.missedAt, timezone)}`
          : null,
        lead.company,
        owner,
      ]}
      className="bg-bad-faint"
    >
      <span className="text-destructive mr-1 text-[15px] font-medium max-sm:w-full">
        Needs a new time
      </span>
      {calendar.change ? (
        <Button asChild variant="outline" size="lg" className={ON_TINT}>
          <HoverLink href={`/sales/calendar?person=${lead.id}`} mark={false}>
            <WaitIcon icon={CalendarClock} data-icon="inline-start" />
            Reschedule
          </HoverLink>
        </Button>
      ) : null}
    </Band>
  );
}

function ComingUp({
  calls,
  steps,
  today,
  timezone,
}: {
  calls: Call[];
  steps: Step[];
  today: string;
  timezone: string;
}) {
  const items = [
    ...calls.map((call) => ({
      id: call.id,
      day: dayKey(call.startsAt, timezone),
      order: call.startsAt,
      href: `/sales/meetings/${call.id}`,
      at: formatTime(call.startsAt, timezone),
      name: call.name,
      line: call.company,
    })),
    ...steps.map((step) => ({
      id: step.id,
      day: step.dueOn as string,
      order: "~",
      href: `/sales/people/${step.personId}`,
      at: STEP_LABEL[step.kind ?? "task"],
      name: step.name,
      line: step.parent ? `${step.title}: ${step.parent}` : step.title,
    })),
  ].sort(
    (a, b) => a.day.localeCompare(b.day) || a.order.localeCompare(b.order),
  );
  const days = [...new Set(items.map((item) => item.day))];
  const dayName = (day: string) =>
    day === addDays(today, 1)
      ? "Tomorrow"
      : formatDateKey(day, { weekday: "long", day: "numeric", month: "short" });

  return (
    <Panel soft title="Coming up">
      {items.length ? (
        <div className="space-y-4">
          {days.map((day) => (
            <div key={day}>
              <h3 className="text-muted-foreground mb-1 text-[13px]">
                {dayName(day)}
              </h3>
              <ul className="-mx-2">
                {items
                  .filter((item) => item.day === day)
                  .map((item) => (
                    <li key={item.id}>
                      <HoverLink
                        href={item.href}
                        mark={false}
                        className={cn(
                          "flex items-baseline gap-3 rounded-lg px-2 py-1.5 transition-colors duration-150 hover:bg-white",
                          RING,
                        )}
                      >
                        <span className="w-19 shrink-0 text-[13px] whitespace-nowrap tabular-nums">
                          {item.at}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">
                            {item.name || "No name"}
                          </span>
                          <span className="text-muted-foreground block truncate text-[13px]">
                            {item.line}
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
        <Nothing>Nothing in the next 7 days.</Nothing>
      )}
    </Panel>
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
  const [sent, markSent] = useOptimistic<string[], string>([], (ids, id) => [
    ...ids,
    id,
  ]);
  const left = leads.filter((lead) => !sent.includes(lead.id));

  return (
    <Section title="LinkedIn messages to send" count={total - sent.length}>
      {left.length ? (
        <ul className="space-y-1.5">
          <Few items={left}>
            {(lead) => (
              <MessageRow
                key={lead.id}
                lead={lead}
                options={options}
                onSent={() => markSent(lead.id)}
                onReplied={() => setReplied(lead)}
              />
            )}
          </Few>
        </ul>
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
