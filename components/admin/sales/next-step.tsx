"use client";

import { useState } from "react";
import {
  Bell,
  CalendarClock,
  CalendarPlus,
  Check,
  ExternalLink,
  Link2,
  NotebookPen,
  Video,
} from "lucide-react";
import { toast } from "sonner";

import { useCanChange, useTab } from "@/components/admin/can-change";
import { logMessage, markNoShow, moveLead } from "@/app/(admin)/sales/actions";
import { ask } from "@/components/admin/sales/ask";
import { ON_TINT } from "@/components/admin/sales/parts";
import { useMoveLead } from "@/components/admin/sales/use-move-lead";
import { useSave } from "@/components/admin/sales/use-save";
import { useTick } from "@/components/admin/sales/use-tick";
import { HoverLink, WaitIcon } from "@/components/admin/link-wait";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { formatShortDay, formatTime } from "@/lib/booking/schedule";
import { cleanLinkedin } from "@/lib/sales/linkedin";
import { nextStep, type NextAction } from "@/lib/sales/next";
import { STAGE_LABEL, type Stage } from "@/lib/sales/stages";
import type { Call, Person, SalesOptions, Step } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const MOVES: Partial<Record<NextAction, { stage: Stage; label: string }>> = {
  request_sent: { stage: "request_sent", label: "Request sent" },
  connected: { stage: "connected", label: "They accepted" },
  proposal_sent: { stage: "proposal_sent", label: "Proposal sent" },
  won: { stage: "won", label: "Won" },
  lost: { stage: "lost", label: "Lost" },
};

const WORDS: Partial<Record<NextAction, string>> = {
  result: "Add the result",
  no_show: "Didn't happen",
  done: "Done",
  plan: "Add next step",
};

export function NextStep({
  person,
  call,
  last,
  steps,
  options,
  now,
  onLink,
}: {
  person: Person;
  call: Call | null;
  last: Call | null;
  steps: Step[];
  options: SalesOptions;
  now: number;
  onLink?: () => void;
}) {
  const { today, settings } = options;
  const { timezone } = settings;
  const canChange = useCanChange();
  const calendar = useTab("sales_calendar");
  const { pending, save } = useSave();
  const { move, moving, dialog } = useMoveLead();
  const [pressed, setPressed] = useState<NextAction | null>(null);
  const planned = person.nextStep ?? null;
  const lead = { id: person.id, name: person.fullName };
  const { pending: ticking, finish } = useTick({
    id: planned?.id ?? "",
    personId: person.id,
    name: person.fullName,
  });
  const busy = pending || moving || ticking;
  const { line, late, main, other } = nextStep(
    person,
    call
      ? {
          when: `${formatShortDay(call.startsAt, timezone)}, ${formatTime(call.startsAt, timezone)}`,
          ended: new Date(call.endsAt).getTime() <= now,
          link: Boolean(call.meetUrl),
          canFill: call.canFill,
          host: call.host,
        }
      : null,
    today,
    settings.maxMessages,
  );
  const profile = cleanLinkedin(person.linkedinUrl);
  const number = person.messageNumber + 1;

  const go = (action: NextAction) => {
    setPressed(action);
    const change = MOVES[action];
    if (change) {
      const before = person.stage;
      save(() => moveLead(person.id, change.stage), {
        loud: true,
        done: () =>
          toast.success(change.label, {
            action: {
              label: "Undo",
              onClick: () =>
                save(() => moveLead(person.id, before), {
                  notice: "Undone",
                  loud: true,
                }),
            },
          }),
      });
    } else if (action === "plan") ask({ kind: "next", lead });
    else if (call && action === "result") ask({ kind: "result", id: call.id });
    else if (action === "done") {
      const step = steps.find((item) => item.id === planned?.id);
      if (step?.kind === "send") ask({ kind: "send", step });
      else finish();
    } else if (action === "reply") move(person, "replied");
    else if (action === "message")
      save(
        () =>
          logMessage(person.id, { direction: "sent", body: "", date: today }),
        { notice: `Message ${number} sent`, loud: true },
      );
    else if (call && action === "no_show")
      save(() => markNoShow(call.id), {
        notice: "Marked as no show",
        loud: true,
      });
  };

  const button = (action: NextAction, strong: boolean) => {
    const look = {
      size: "lg",
      variant: strong ? "admin-cta" : "outline",
      className: strong ? "max-sm:order-first max-sm:w-full" : ON_TINT,
    } as const;
    if (!canChange && action !== "meeting" && action !== "join") return null;
    if (action === "book" || action === "rebook")
      return calendar.change ? (
        <Button key={action} asChild {...look}>
          <HoverLink href={`/sales/calendar?person=${person.id}`} mark={false}>
            <WaitIcon
              icon={action === "book" ? CalendarPlus : CalendarClock}
              data-icon="inline-start"
            />
            {action === "book" ? "Book meeting" : "Reschedule"}
          </HoverLink>
        </Button>
      ) : null;
    if (action === "link")
      return onLink ? (
        <Button key={action} type="button" {...look} onClick={onLink}>
          <Link2 data-icon="inline-start" />
          Link booking
        </Button>
      ) : null;
    if (last && action === "meeting")
      return (
        <Button key={action} asChild {...look}>
          <HoverLink href={`/sales/meetings/${last.id}`} mark={false}>
            <WaitIcon icon={NotebookPen} data-icon="inline-start" />
            Open meeting
          </HoverLink>
        </Button>
      );
    if (call?.meetUrl && action === "join")
      return (
        <Button key={action} asChild {...look}>
          <a href={call.meetUrl} target="_blank" rel="noopener noreferrer">
            <Video data-icon="inline-start" />
            Join Google Meet
          </a>
        </Button>
      );
    const label =
      action === "message"
        ? `Message ${number} sent`
        : action === "reply"
          ? "They replied"
          : (WORDS[action] ?? MOVES[action]?.label ?? "");
    const send = action === "done" && planned?.kind === "send";
    return (
      <Button
        key={action}
        type="button"
        {...look}
        disabled={busy}
        onClick={() => go(action)}
      >
        {busy && pressed === action ? (
          <Spinner data-icon="inline-start" />
        ) : strong ? (
          <Check data-icon="inline-start" />
        ) : null}
        {send ? "Send" : label}
      </Button>
    );
  };

  return (
    <div className="flex flex-col gap-3 lg:items-end">
      {line === STAGE_LABEL[person.stage] ? null : (
        <p
          key={pressed ? line : "first"}
          aria-live="polite"
          className={cn(
            "text-[15px] leading-5 font-medium",
            late && "text-destructive",
            pressed &&
              "animate-in fade-in-0 slide-in-from-bottom-1 duration-200",
          )}
        >
          {line}
        </p>
      )}
      <div className="flex flex-wrap gap-2 lg:justify-end">
        {profile ? (
          <Button asChild variant="outline" size="lg" className={ON_TINT}>
            <a href={profile} target="_blank" rel="noopener noreferrer">
              <ExternalLink data-icon="inline-start" />
              LinkedIn
            </a>
          </Button>
        ) : null}
        {canChange ? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            className={ON_TINT}
            onClick={() => ask({ kind: "remind", lead })}
          >
            <Bell data-icon="inline-start" />
            Remind me
          </Button>
        ) : null}
        {last && main !== "meeting" && other !== "meeting"
          ? button("meeting", false)
          : null}
        {other ? button(other, false) : null}
        {main ? button(main, true) : null}
      </div>
      {dialog}
    </div>
  );
}
