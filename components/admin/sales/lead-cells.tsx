"use client";

import { useOptimistic } from "react";
import { Check, ChevronDown, Send, Star } from "lucide-react";

import { useCanChange, useTab } from "@/components/admin/can-change";
import {
  changeLeads,
  logMessage,
  setStar,
  setTemperature,
} from "@/app/(admin)/sales/actions";
import {
  HEAT,
  profileTile,
  RING,
  STAGE_DOT,
  STAGE_LOOK,
} from "@/components/admin/sales/parts";
import { HoverLink } from "@/components/admin/link-wait";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Toggle } from "@/components/ui/toggle";
import type { SalesResult } from "@/data/sales";
import { formatShortDay, formatTime } from "@/lib/booking/schedule";
import {
  STAGE_LABEL,
  STAGES,
  TEMPERATURE_LABEL,
  TEMPERATURES,
  type Stage,
} from "@/lib/sales/stages";
import type { Person, SalesOptions } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

export type Quick = (
  work: () => Promise<SalesResult<unknown>>,
  notice: string,
  soon?: () => void,
) => void;

export type Move = (lead: Person, stage: Stage, soon?: () => void) => void;

function CellMenu({
  label,
  trigger,
  wide,
  solid,
  children,
}: {
  label: string;
  trigger: React.ReactNode;
  wide?: boolean;
  solid?: boolean;
  children: React.ReactNode;
}) {
  const canChange = useCanChange();
  if (!canChange)
    return (
      <span
        className={cn(
          "inline-flex h-7 max-w-full min-w-0 items-center text-[13px]",
          solid && "h-8 rounded-lg bg-white px-2.5 shadow-xs",
        )}
      >
        <span className="min-w-0 truncate">{trigger}</span>
      </span>
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          aria-label={label}
          className={cn(
            "group/cell -mx-1.5 h-7 max-w-full min-w-12 justify-start gap-1 px-1.5 text-[13px] font-normal",
            wide && "min-w-24",
            solid &&
              "mx-0 h-8 bg-white px-2 shadow-xs hover:bg-white hover:shadow-md aria-expanded:bg-white",
          )}
        >
          <span className="min-w-0 truncate">{trigger}</span>
          <ChevronDown
            className={cn(
              "text-muted-foreground size-3 shrink-0",
              !solid &&
                "opacity-0 transition-opacity duration-150 group-hover/cell:opacity-100 group-focus-visible/cell:opacity-100 group-data-[state=open]/cell:opacity-100 [@media(hover:none)]:opacity-100",
            )}
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-(--radix-dropdown-menu-content-available-height) min-w-44 overflow-y-auto"
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Choice({
  on,
  onSelect,
  children,
}: {
  on: boolean;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  return (
    <DropdownMenuItem onSelect={on ? undefined : onSelect}>
      {children}
      {on ? <Check className="ml-auto" /> : null}
    </DropdownMenuItem>
  );
}

const named = (lead: Person) => lead.fullName || "this lead";

export const starNote = (
  lead: Pick<Person, "starBy" | "starChangedAt">,
  on: boolean,
  timezone: string,
) => {
  if (!lead.starChangedAt || !lead.starBy)
    return on ? "Starred, click to unstar" : "Star to keep on top";
  return `${on ? "Starred" : "Unstarred"} by ${lead.starBy}, ${formatShortDay(lead.starChangedAt, timezone)}`;
};

export function StarButton({
  on,
  name,
  note,
  className,
  ...props
}: {
  on: boolean;
  name: string;
  note?: string;
  className?: string;
} & Omit<React.ComponentProps<"button">, "children">) {
  const canChange = useCanChange();
  if (!canChange)
    return on ? (
      <span
        role="img"
        aria-label="Starred"
        title={note}
        className="grid size-7 shrink-0 place-items-center text-amber-600"
      >
        <Star className="size-4 fill-current" />
      </span>
    ) : null;
  return (
    <Toggle
      pressed={on}
      aria-label={on ? `Unstar ${name}` : `Star ${name}`}
      title={note}
      className={cn(
        "size-7 min-w-7 shrink-0 px-0 aria-pressed:bg-transparent data-[state=on]:bg-transparent",
        on
          ? "text-amber-600 hover:text-amber-700"
          : "text-[#87928c] hover:text-amber-600",
        className,
      )}
      {...props}
    >
      <Star className={cn("size-4", on && "fill-current")} />
    </Toggle>
  );
}

export function StarCell({
  lead,
  timezone,
  quick,
  className,
}: {
  lead: Person;
  timezone: string;
  quick: Quick;
  className?: string;
}) {
  const [on, show] = useOptimistic(Boolean(lead.starred));
  return (
    <StarButton
      on={on}
      name={named(lead)}
      note={starNote(lead, on, timezone)}
      className={className}
      onClick={() =>
        quick(
          () => setStar(lead.id, !on),
          on ? "Unstarred" : "Starred",
          () => show(!on),
        )
      }
    />
  );
}

const CAN_SEND: readonly Stage[] = ["connected", "messaged", "replied"];

export function StageCell({
  solid,
  lead,
  today,
  quick,
  onMove,
}: {
  solid?: boolean;
  lead: Person;
  today: string;
  quick: Quick;
  onMove: Move;
}) {
  const [shown, show] = useOptimistic({
    stage: lead.stage,
    number: lead.messageNumber,
  });
  const next = lead.messageNumber + 1;
  const text =
    shown.stage === "messaged" && shown.number > 0
      ? `Msg ${shown.number} sent`
      : STAGE_LABEL[shown.stage];
  return (
    <CellMenu
      solid={solid}
      label={`Change stage of ${named(lead)}`}
      trigger={
        solid ? (
          <span className="flex items-center gap-2 font-medium">
            <span
              aria-hidden
              className={cn("size-2 rounded-full", STAGE_DOT[shown.stage])}
            />
            {text}
          </span>
        ) : (
          <span
            className={cn(
              "inline-block rounded-md px-2 py-0.5 leading-[18px]",
              STAGE_LOOK[shown.stage],
            )}
          >
            {text}
          </span>
        )
      }
    >
      {CAN_SEND.includes(lead.stage) ? (
        <>
          <DropdownMenuItem
            onSelect={() =>
              quick(
                () =>
                  logMessage(lead.id, {
                    direction: "sent",
                    body: "",
                    date: today,
                  }),
                `Message ${next} sent`,
                () => show({ stage: "messaged", number: next }),
              )
            }
          >
            <Send />
            Message {next} sent today
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>
      ) : null}
      {STAGES.map((stage) => (
        <Choice
          key={stage}
          on={stage === shown.stage}
          onSelect={() =>
            onMove(lead, stage, () =>
              show({ stage, number: lead.messageNumber }),
            )
          }
        >
          {STAGE_LABEL[stage]}
        </Choice>
      ))}
    </CellMenu>
  );
}

export function MeetingCell({
  lead,
  timezone,
}: {
  lead: Person;
  timezone: string;
}) {
  const calendar = useTab("sales_calendar");
  const look = cn(
    "hover:text-foreground text-muted-foreground rounded text-[13px] leading-[18px] whitespace-nowrap tabular-nums underline-offset-4 hover:underline",
    RING,
  );
  if (lead.meeting)
    return (
      <HoverLink href={`/sales/meetings/${lead.meeting.id}`} className={look}>
        {formatShortDay(lead.meeting.startsAt, timezone)},{" "}
        {formatTime(lead.meeting.startsAt, timezone)}
      </HoverLink>
    );
  const again = lead.stage === "reschedule";
  if ((!again && lead.stage !== "meeting_booked") || !calendar.change)
    return null;
  return (
    <HoverLink
      href={`/sales/calendar?person=${lead.id}`}
      className={cn(look, again && "text-destructive font-medium")}
    >
      {again ? "Pick a new time" : "Book meeting"}
    </HoverLink>
  );
}

export function TemperatureCell({
  solid,
  lead,
  quick,
}: {
  solid?: boolean;
  lead: Person;
  quick: Quick;
}) {
  const [shown, show] = useOptimistic(lead.temperature);
  return (
    <CellMenu
      solid={solid}
      label={`Change temperature of ${named(lead)}`}
      trigger={
        <span
          className={cn(
            "flex items-center gap-2",
            shown === "cold" ? "text-muted-foreground" : "font-medium",
          )}
        >
          <span
            aria-hidden
            className={cn("size-2 rounded-full", HEAT[shown])}
          />
          {TEMPERATURE_LABEL[shown]}
        </span>
      }
    >
      {TEMPERATURES.map((value) => (
        <Choice
          key={value}
          on={value === shown}
          onSelect={() =>
            quick(
              () => setTemperature(lead.id, value),
              `Marked ${TEMPERATURE_LABEL[value].toLowerCase()}`,
              () => show(value),
            )
          }
        >
          {TEMPERATURE_LABEL[value]}
        </Choice>
      ))}
    </CellMenu>
  );
}

export function ProfileCell({
  solid,
  lead,
  options,
  quick,
}: {
  solid?: boolean;
  lead: Person;
  options: SalesOptions;
  quick: Quick;
}) {
  const profiles = options.profiles.filter(
    (item) => !item.archived || item.id === lead.profileId,
  );
  const [shown, show] = useOptimistic(lead.profileId);
  const current = options.profiles.find((item) => item.id === shown);
  const badge = current ? (
    <span className="text-muted-foreground flex min-w-0 items-center gap-2 text-[13px]">
      <span
        aria-hidden
        className={cn(
          "size-2 shrink-0 rounded-full",
          profileTile(current.color),
        )}
      />
      <span className="truncate">{current.name}</span>
    </span>
  ) : (
    <span className="text-muted-foreground text-[13px]">No profile</span>
  );
  if (!profiles.length) return badge;
  return (
    <CellMenu
      solid={solid}
      label={`Change profile of ${named(lead)}`}
      wide
      trigger={badge}
    >
      {profiles.map((item) => (
        <Choice
          key={item.id}
          on={item.id === shown}
          onSelect={() =>
            quick(
              () => changeLeads([lead.id], { kind: "profile", value: item.id }),
              `Moved to ${item.name}`,
              () => show(item.id),
            )
          }
        >
          <span
            aria-hidden
            className={cn("size-2 rounded-full", profileTile(item.color))}
          />
          {item.name}
        </Choice>
      ))}
    </CellMenu>
  );
}
