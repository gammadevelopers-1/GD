"use client";

import Link from "next/link";
import { ArrowUpRight, Check, ChevronDown, Reply, Send } from "lucide-react";

import {
  changeLeads,
  logMessage,
  setLeadOwner,
  setTemperature,
} from "@/app/(admin)/sales/actions";
import { StagePill, TemperaturePill } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { SalesResult } from "@/data/sales";
import { FOCUS_RING, TONE_INK } from "@/lib/admin-ui";
import {
  STAGE_LABEL,
  STAGES,
  TEMPERATURE_LABEL,
  TEMPERATURES,
  type Stage,
} from "@/lib/sales/stages";
import { leadStatus } from "@/lib/sales/status";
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
            "group/cell -mx-1.5 inline-flex h-8 max-w-full min-w-12 items-center gap-1 rounded-lg px-1.5 text-left font-normal! transition-colors duration-150 hover:bg-black/[0.045] data-[state=open]:bg-black/[0.06]",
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
        className="max-h-80 min-w-44 overflow-y-auto"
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

export function StageCell({ lead, onMove }: { lead: Person; onMove: Move }) {
  return (
    <CellMenu
      label={`Change stage of ${named(lead)}`}
      trigger={<StagePill value={lead.stage} />}
    >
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

const CAN_SEND: readonly Stage[] = ["connected", "messaged", "replied"];
const CAN_REPLY: readonly Stage[] = ["request_sent", "connected", "messaged"];

export function StatusCell({
  lead,
  today,
  now,
  quick,
  onMove,
}: {
  lead: Person;
  today: string;
  now: number;
  quick: Quick;
  onMove: Move;
}) {
  const status = leadStatus(lead, today, now);
  const next = lead.messageNumber + 1;
  const send = CAN_SEND.includes(lead.stage);
  const reply = CAN_REPLY.includes(lead.stage);
  return (
    <CellMenu
      label={`Update ${named(lead)}`}
      wide
      trigger={
        status ? (
          <span
            className={cn(
              "text-[12px] whitespace-nowrap tabular-nums",
              TONE_INK[status.tone],
              status.overdue && "font-semibold",
            )}
          >
            {status.label}
          </span>
        ) : null
      }
    >
      {lead.stage === "sourced" ? (
        <DropdownMenuItem onSelect={() => onMove(lead, "request_sent")}>
          <Send />
          Request sent
        </DropdownMenuItem>
      ) : null}
      {lead.stage === "request_sent" ? (
        <DropdownMenuItem onSelect={() => onMove(lead, "connected")}>
          <Check />
          They accepted
        </DropdownMenuItem>
      ) : null}
      {send ? (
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
      ) : null}
      {reply ? (
        <DropdownMenuItem onSelect={() => onMove(lead, "replied")}>
          <Reply />
          They replied
        </DropdownMenuItem>
      ) : null}
      {send || reply || lead.stage === "sourced" ? (
        <DropdownMenuSeparator />
      ) : null}
      <DropdownMenuItem asChild>
        <Link href={`/sales/people/${lead.id}`}>
          <ArrowUpRight />
          Open lead
        </Link>
      </DropdownMenuItem>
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
  if (!profiles.length)
    return <span className="text-black/65">{lead.profile}</span>;
  return (
    <CellMenu
      label={`Change profile of ${named(lead)}`}
      wide
      trigger={<span className="text-black/65">{lead.profile}</span>}
    >
      {profiles.map((item) => (
        <Choice
          key={item.id}
          on={item.id === lead.profileId}
          onSelect={() =>
            quick(
              () => changeLeads([lead.id], { kind: "profile", value: item.id }),
              "Profile changed",
            )
          }
        >
          {item.name}
        </Choice>
      ))}
    </CellMenu>
  );
}

export function OwnerCell({
  lead,
  options,
  quick,
}: {
  lead: Person;
  options: SalesOptions;
  quick: Quick;
}) {
  if (!options.team.length)
    return <span className="text-black/65">{lead.owner}</span>;
  return (
    <CellMenu
      label={`Change owner of ${named(lead)}`}
      wide
      trigger={<span className="text-black/65">{lead.owner}</span>}
    >
      {options.team.map((member) => (
        <Choice
          key={member.id}
          on={member.id === lead.ownerId}
          onSelect={() =>
            quick(() => setLeadOwner(lead.id, member.id), "Owner changed")
          }
        >
          {member.name}
        </Choice>
      ))}
    </CellMenu>
  );
}
