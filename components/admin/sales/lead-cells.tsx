"use client";

import Link from "next/link";
import {
  CalendarCheck,
  CalendarPlus,
  Check,
  ChevronDown,
  Send,
  Star,
} from "lucide-react";

import {
  changeLeads,
  logMessage,
  setStar,
  setTemperature,
} from "@/app/(admin)/sales/actions";
import {
  ProfileBadge,
  profileTile,
  StagePill,
  TemperaturePill,
} from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { SalesResult } from "@/data/sales";
import { FOCUS_RING } from "@/lib/admin-ui";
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
) => void;

export type Move = (lead: Person, stage: Stage) => void;

function CellMenu({
  label,
  trigger,
  wide,
  children,
}: {
  label: string;
  trigger: React.ReactNode;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="bare"
          size="none"
          aria-label={label}
          className={cn(
            "group/cell -mx-1.5 inline-flex h-8 max-w-full min-w-12 items-center gap-1 rounded-lg px-1.5 text-left font-normal! hover:bg-transparent data-[state=open]:bg-transparent",
            wide && "min-w-24",
            FOCUS_RING,
          )}
        >
          <span className="min-w-0 truncate">{trigger}</span>
          <ChevronDown className="size-3 shrink-0 text-black/40 opacity-0 transition-opacity duration-150 group-hover/cell:opacity-100 group-focus-visible/cell:opacity-100 group-data-[state=open]/cell:opacity-100 [@media(hover:none)]:opacity-100" />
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

export function StarButton({
  on,
  name,
  className,
  ...props
}: {
  on: boolean;
  name: string;
  className?: string;
} & Omit<React.ComponentProps<"button">, "children">) {
  return (
    <Button
      type="button"
      variant="admin-icon"
      size="none"
      aria-pressed={on}
      aria-label={on ? `Unstar ${name}` : `Star ${name}`}
      title={on ? "Starred, click to unstar" : "Star to keep on top"}
      className={cn(
        "size-7 shrink-0 rounded-md",
        on
          ? "text-amber-600 hover:text-amber-700"
          : "text-black/25 hover:text-black/60",
        className,
      )}
      {...props}
    >
      <Star className={cn("size-4", on && "fill-current")} />
    </Button>
  );
}

export function StarCell({
  lead,
  quick,
  className,
}: {
  lead: Person;
  quick: Quick;
  className?: string;
}) {
  const on = Boolean(lead.starred);
  return (
    <StarButton
      on={on}
      name={named(lead)}
      className={className}
      onClick={() =>
        quick(() => setStar(lead.id, !on), on ? "Unstarred" : "Starred")
      }
    />
  );
}

const CAN_SEND: readonly Stage[] = ["connected", "messaged", "replied"];

export function StageCell({
  lead,
  today,
  quick,
  onMove,
}: {
  lead: Person;
  today: string;
  quick: Quick;
  onMove: Move;
}) {
  const next = lead.messageNumber + 1;
  return (
    <CellMenu
      label={`Change stage of ${named(lead)}`}
      trigger={
        <StagePill
          value={lead.stage}
          label={
            lead.stage === "messaged" && lead.messageNumber > 0
              ? `Msg ${lead.messageNumber} sent`
              : undefined
          }
        />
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
                `Message ${next} logged`,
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
          on={stage === lead.stage}
          onSelect={() => onMove(lead, stage)}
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
  if (lead.meeting)
    return (
      <Link
        href={`/sales/meetings/${lead.meeting.id}`}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[12.5px] font-medium whitespace-nowrap text-black/75 tabular-nums transition-colors hover:bg-black/[0.05] hover:text-black",
          FOCUS_RING,
        )}
      >
        <CalendarCheck className="size-3.5 text-blue-700" />
        {formatShortDay(lead.meeting.startsAt, timezone)},{" "}
        {formatTime(lead.meeting.startsAt, timezone)}
      </Link>
    );
  if (lead.stage !== "meeting_booked") return null;
  return (
    <Button
      asChild
      variant="admin-secondary"
      size="admin-xs"
      className="text-xs! font-semibold!"
    >
      <Link href={`/sales/calendar?person=${lead.id}`}>
        <CalendarPlus className="size-3.5" />
        Book meeting
      </Link>
    </Button>
  );
}

export function TemperatureCell({
  lead,
  quick,
}: {
  lead: Person;
  quick: Quick;
}) {
  return (
    <CellMenu
      label={`Change temperature of ${named(lead)}`}
      trigger={<TemperaturePill value={lead.temperature} />}
    >
      {TEMPERATURES.map((value) => (
        <Choice
          key={value}
          on={value === lead.temperature}
          onSelect={() =>
            quick(
              () => setTemperature(lead.id, value),
              `Marked ${TEMPERATURE_LABEL[value].toLowerCase()}`,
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
  lead,
  options,
  quick,
}: {
  lead: Person;
  options: SalesOptions;
  quick: Quick;
}) {
  const profiles = options.profiles.filter(
    (item) => !item.archived || item.id === lead.profileId,
  );
  const current = options.profiles.find((item) => item.id === lead.profileId);
  const badge = current ? (
    <ProfileBadge name={current.name} color={current.color} />
  ) : (
    <span className="text-[12px] text-black/35">None</span>
  );
  if (!profiles.length) return badge;
  return (
    <CellMenu label={`Change profile of ${named(lead)}`} wide trigger={badge}>
      {profiles.map((item) => (
        <Choice
          key={item.id}
          on={item.id === lead.profileId}
          onSelect={() =>
            quick(
              () => changeLeads([lead.id], { kind: "profile", value: item.id }),
              `Moved to ${item.name}`,
            )
          }
        >
          <span
            aria-hidden
            className={cn("size-2.5 rounded-[3px]", profileTile(item.color))}
          />
          {item.name}
        </Choice>
      ))}
    </CellMenu>
  );
}
