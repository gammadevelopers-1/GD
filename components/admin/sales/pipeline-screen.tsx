"use client";

import { memo, useOptimistic, useState } from "react";
import { Bell, FileUp, MoreHorizontal } from "lucide-react";

import { useCanChange } from "@/components/admin/can-change";
import { HoverLink, WaitIcon } from "@/components/admin/link-wait";
import { ask } from "@/components/admin/sales/ask";
import { FilterBar } from "@/components/admin/sales/filter-bar";
import { WaitArea } from "@/components/admin/sales/nav";
import {
  HEAT,
  profileTile,
  SalesHeading,
  STAGE_DOT,
} from "@/components/admin/sales/parts";
import { BoardSkeleton } from "@/components/admin/sales/skeletons";
import { useMoveLead } from "@/components/admin/sales/use-move-lead";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { TONE_INK } from "@/lib/admin-ui";
import type { LeadFilters } from "@/lib/sales/filters";
import {
  STAGE_LABEL,
  STAGES,
  TEMPERATURE_LABEL,
  type Stage,
} from "@/lib/sales/stages";
import { dueLabel, leadStatus, missLabel } from "@/lib/sales/status";
import type { Board, LeadCard, SalesOptions } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const PATH = "/sales/pipeline";

function moveCard(
  board: Board,
  { lead, stage }: { lead: LeadCard; stage: Stage },
): Board {
  const from = board[lead.stage];
  const to = board[stage] ?? { total: 0, cards: [] };
  return {
    ...board,
    [lead.stage]: {
      total: Math.max(0, (from?.total ?? 1) - 1),
      cards: from?.cards.filter((card) => card.id !== lead.id) ?? [],
    },
    [stage]: {
      total: to.total + 1,
      cards: [{ ...lead, stage }, ...to.cards],
    },
  };
}

export function PipelineScreen({
  board: saved,
  filters,
  options,
  now,
  canImport,
  everyone,
}: {
  board: Board;
  filters: LeadFilters;
  options: SalesOptions;
  now: number;
  canImport: boolean;
  everyone: boolean;
}) {
  const { move, dialog } = useMoveLead();
  const [board, shift] = useOptimistic(saved, moveCard);
  const [dragged, setDragged] = useState<LeadCard | null>(null);
  const [over, setOver] = useState<Stage | null>(null);
  const send = (lead: LeadCard, stage: Stage) =>
    move(lead, stage, () => shift({ lead, stage }));

  return (
    <div>
      <SalesHeading title="Pipeline">
        {canImport ? (
          <Button asChild variant="outline" size="lg">
            <HoverLink href="/sales/import" mark={false}>
              <WaitIcon icon={FileUp} data-icon="inline-start" />
              Import CSV
            </HoverLink>
          </Button>
        ) : null}
      </SalesHeading>
      <FilterBar
        path={PATH}
        label="Pipeline"
        filters={filters}
        options={options}
        everyone={everyone}
      />

      <WaitArea path={PATH} fallback={<BoardSkeleton />}>
        <ScrollArea className="-mx-1">
          <div className="flex gap-3 px-1 pb-4">
            {STAGES.map((stage) => {
              const column = board[stage];
              const cards = column?.cards ?? [];
              const total = column?.total ?? 0;
              const allowed = dragged !== null && dragged.stage !== stage;
              return (
                <section
                  key={stage}
                  aria-label={STAGE_LABEL[stage]}
                  onDragOver={(event) => {
                    if (!allowed) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                    if (over !== stage) setOver(stage);
                  }}
                  onDragLeave={(event) => {
                    if (
                      !event.currentTarget.contains(event.relatedTarget as Node)
                    )
                      setOver((before) => (before === stage ? null : before));
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    setOver(null);
                    if (dragged) send(dragged, stage);
                    setDragged(null);
                  }}
                  className={cn(
                    "flex w-[236px] shrink-0 flex-col rounded-2xl transition-colors duration-150",
                    over === stage ? "bg-good-soft" : "bg-muted",
                  )}
                >
                  <h2 className="flex items-center gap-2 px-4 pt-3.5 pb-2.5 text-sm font-semibold tracking-[-0.01em]">
                    <span
                      aria-hidden
                      className={cn("size-2 rounded-full", STAGE_DOT[stage])}
                    />
                    {STAGE_LABEL[stage]}
                    <span className="text-muted-foreground ml-auto text-[13px] font-normal tabular-nums">
                      {total.toLocaleString("en-US")}
                    </span>
                  </h2>
                  <ScrollArea viewportClassName="h-[calc(100dvh-16.5rem-var(--notice))] min-h-72 [&>div]:block!">
                    <ul className="space-y-2 px-2 pb-2">
                      {cards.map((lead) => (
                        <Card
                          key={lead.id}
                          lead={lead}
                          options={options}
                          now={now}
                          lifted={dragged?.id === lead.id}
                          onLift={setDragged}
                          onDropped={() => {
                            setDragged(null);
                            setOver(null);
                          }}
                          onMove={send}
                        />
                      ))}
                    </ul>
                    {total > cards.length && cards.length ? (
                      <p className="text-muted-foreground px-2 pt-1 pb-3 text-center text-[13px]">
                        {cards.length} of {total.toLocaleString("en-US")}
                      </p>
                    ) : null}
                  </ScrollArea>
                </section>
              );
            })}
          </div>
          <ScrollBar orientation="horizontal" />
        </ScrollArea>
      </WaitArea>
      {dialog}
    </div>
  );
}

type CardProps = {
  lead: LeadCard;
  options: SalesOptions;
  now: number;
  lifted: boolean;
  onLift: (lead: LeadCard) => void;
  onDropped: () => void;
  onMove: (lead: LeadCard, stage: Stage) => void;
};

const Card = memo(function Card({
  lead,
  options,
  now,
  lifted,
  onLift,
  onDropped,
  onMove,
}: CardProps) {
  const canChange = useCanChange();
  const planned = lead.nextStep;
  // The next step has its own line, so the status leaves it out.
  const status = leadStatus(
    planned ? { ...lead, nextStepOn: null } : lead,
    options.today,
    now,
  );
  const profile = options.profiles.find((item) => item.name === lead.profile);
  return (
    <li
      draggable={canChange}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", lead.fullName);
        onLift(lead);
      }}
      onDragEnd={onDropped}
      className={cn(
        "bg-card relative rounded-xl p-3 shadow-xs transition-shadow duration-150 [contain-intrinsic-size:auto_86px] [content-visibility:auto] hover:shadow-md",
        canChange && "cursor-grab active:cursor-grabbing",
        lifted && "opacity-45",
      )}
    >
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1">
          <HoverLink
            href={`/sales/people/${lead.id}`}
            draggable={false}
            className="focus-visible:after:ring-ring/50 block truncate text-sm leading-5 font-medium outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2"
          >
            {lead.fullName || "No name"}
          </HoverLink>
          <p className="text-muted-foreground truncate text-[13px] leading-[18px]">
            {lead.company || "No company"}
          </p>
        </div>
        {canChange ? <MoveMenu lead={lead} onMove={onMove} /> : null}
      </div>
      <div className="mt-2 flex items-center gap-2 text-xs">
        <span
          aria-hidden
          title={TEMPERATURE_LABEL[lead.temperature]}
          className={cn("size-2 shrink-0 rounded-full", HEAT[lead.temperature])}
        />
        <span
          className={cn(
            lead.temperature === "cold"
              ? "text-muted-foreground"
              : "font-medium",
          )}
        >
          {TEMPERATURE_LABEL[lead.temperature]}
        </span>
        {lead.flag ? (
          <span
            className={cn(
              "ml-auto truncate font-medium",
              TONE_INK[lead.flag === "no_show" ? "danger" : "info"],
            )}
          >
            {lead.flag === "no_show" ? missLabel(lead.misses) : "Rescheduled"}
          </span>
        ) : status ? (
          <span
            className={cn(
              "ml-auto truncate tabular-nums",
              status.tone === "muted"
                ? "text-muted-foreground"
                : TONE_INK[status.tone],
              status.overdue && "font-medium",
            )}
          >
            {status.label}
          </span>
        ) : profile ? (
          <span className="text-muted-foreground ml-auto flex min-w-0 items-center gap-1.5">
            <span
              aria-hidden
              className={cn(
                "size-2 shrink-0 rounded-full",
                profileTile(profile.color),
              )}
            />
            <span className="truncate">{profile.name}</span>
          </span>
        ) : null}
      </div>
      {planned ? (
        <p
          title={planned.owner ?? undefined}
          className={cn(
            "mt-1.5 flex min-w-0 gap-1 text-xs tabular-nums",
            planned.dueOn && planned.dueOn < options.today
              ? "text-destructive font-medium"
              : "text-muted-foreground",
          )}
        >
          <span className="truncate">{planned.title}</span>
          {planned.dueOn ? (
            <span className="shrink-0">
              {dueLabel(planned.dueOn, options.today)}
            </span>
          ) : null}
        </p>
      ) : null}
    </li>
  );
}, sameCard);

function sameCard(before: CardProps, after: CardProps) {
  return (
    before.lead === after.lead &&
    before.lifted === after.lifted &&
    before.options === after.options &&
    before.now === after.now
  );
}

function MoveMenu({
  lead,
  onMove,
}: {
  lead: LeadCard;
  onMove: (lead: LeadCard, stage: Stage) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Options for ${lead.fullName || "this lead"}`}
          className="text-muted-foreground relative z-1 -mt-1 -mr-1.5"
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="max-h-(--radix-dropdown-menu-content-available-height) min-w-44 overflow-y-auto">
        <DropdownMenuItem
          onSelect={() =>
            ask({ kind: "remind", lead: { id: lead.id, name: lead.fullName } })
          }
        >
          <Bell />
          Remind me
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {STAGES.filter((stage) => stage !== lead.stage).map((stage) => (
          <DropdownMenuItem key={stage} onSelect={() => onMove(lead, stage)}>
            <span
              aria-hidden
              className={cn("size-2 rounded-full", STAGE_DOT[stage])}
            />
            {STAGE_LABEL[stage]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
