"use client";

import Link from "next/link";
import { useState } from "react";
import { FileUp, MoreHorizontal } from "lucide-react";

import { FilterBar } from "@/components/admin/sales/filter-bar";
import {
  Crumbs,
  SalesHeading,
  TemperaturePill,
} from "@/components/admin/sales/parts";
import { useMoveLead } from "@/components/admin/sales/use-move-lead";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { TONE_INK } from "@/lib/admin-ui";
import { filterParams, type LeadFilters } from "@/lib/sales/filters";
import { STAGE_LABEL, STAGES, type Stage } from "@/lib/sales/stages";
import { leadStatus } from "@/lib/sales/status";
import type { Board, LeadCard, SalesOptions } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

export function PipelineScreen({
  board,
  filters,
  options,
  now,
  canImport,
}: {
  board: Board;
  filters: LeadFilters;
  options: SalesOptions;
  now: number;
  canImport: boolean;
}) {
  const { move, moving, dialog } = useMoveLead(options.today);
  const [dragged, setDragged] = useState<LeadCard | null>(null);
  const [over, setOver] = useState<Stage | null>(null);

  return (
    <div>
      <Crumbs
        items={[{ label: "Sales", href: "/sales" }, { label: "Pipeline" }]}
      />
      <SalesHeading title="Pipeline">
        {canImport ? (
          <Button
            asChild
            variant="admin-secondary"
            size="admin"
            className="text-[13px]"
          >
            <Link href="/sales/import">
              <FileUp className="size-3.5" />
              Import CSV
            </Link>
          </Button>
        ) : null}
      </SalesHeading>
      <FilterBar path="/sales/pipeline" filters={filters} options={options} />

      <ScrollArea
        className={cn("-mx-1 transition-opacity", moving && "opacity-60")}
      >
        <div className="flex gap-3 px-1 pb-4">
          {STAGES.map((stage) => {
            const column = board[stage];
            const cards = column?.cards ?? [];
            const total = column?.total ?? 0;
            const allowed = dragged !== null && dragged.stage !== stage;
            const all = filterParams({ ...filters, stage });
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
                  if (dragged) move(dragged, stage);
                  setDragged(null);
                }}
                className={cn(
                  "flex w-[236px] shrink-0 flex-col rounded-[20px] border bg-black/[0.025] transition-colors duration-150",
                  over === stage
                    ? "border-gd-green-edge/50 bg-gd-green/[0.08]"
                    : "border-black/[0.06]",
                )}
              >
                <h2 className="flex items-center justify-between gap-2 px-3.5 pt-3 pb-2 text-[13px] font-semibold tracking-[-0.01em]">
                  {STAGE_LABEL[stage]}
                  <span className="text-[12px] font-medium text-black/50 tabular-nums">
                    {total.toLocaleString("en-US")}
                  </span>
                </h2>
                <ScrollArea viewportClassName="h-[calc(100dvh-19rem)] min-h-72">
                  <ul className="space-y-2 px-2 pb-2">
                    {cards.map((lead) => (
                      <Card
                        key={lead.id}
                        lead={lead}
                        today={options.today}
                        now={now}
                        lifted={dragged?.id === lead.id}
                        onLift={setDragged}
                        onDropped={() => {
                          setDragged(null);
                          setOver(null);
                        }}
                        onMove={(to) => move(lead, to)}
                      />
                    ))}
                  </ul>
                  {total > cards.length ? (
                    <Link
                      href={`/sales/leads?${all}`}
                      className="focus-visible:ring-gd-green/40 mx-2 mb-2 block rounded-lg py-2 text-center text-[12px] font-medium text-black/60 hover:bg-black/[0.04] hover:text-black focus-visible:ring-2 focus-visible:outline-none"
                    >
                      See all {total.toLocaleString("en-US")}
                    </Link>
                  ) : null}
                </ScrollArea>
              </section>
            );
          })}
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
      {dialog}
    </div>
  );
}

function Card({
  lead,
  today,
  now,
  lifted,
  onLift,
  onDropped,
  onMove,
}: {
  lead: LeadCard;
  today: string;
  now: number;
  lifted: boolean;
  onLift: (lead: LeadCard) => void;
  onDropped: () => void;
  onMove: (stage: Stage) => void;
}) {
  const status = leadStatus(lead, today, now);
  return (
    <li
      draggable
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", lead.fullName);
        onLift(lead);
      }}
      onDragEnd={onDropped}
      className={cn(
        "relative cursor-grab rounded-xl border bg-white p-3 transition duration-150 hover:border-black/20 active:cursor-grabbing",
        status?.overdue ? "border-red-700/35" : "border-black/[0.07]",
        lifted && "opacity-45",
      )}
    >
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1">
          <Link
            href={`/sales/people/${lead.id}`}
            draggable={false}
            className="focus-visible:after:ring-gd-green/40 block truncate text-[13px] leading-5 font-semibold after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2"
          >
            {lead.fullName}
          </Link>
          <p className="truncate text-[12px] text-black/55">
            {lead.company || "No company"}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="admin-icon"
              size="none"
              aria-label={`Move ${lead.fullName}`}
              className="relative z-1 -mt-1 -mr-1.5"
            >
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="max-h-80 overflow-y-auto">
            {STAGES.filter((stage) => stage !== lead.stage).map((stage) => (
              <DropdownMenuItem key={stage} onSelect={() => onMove(stage)}>
                {STAGE_LABEL[stage]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <TemperaturePill value={lead.temperature} />
        {status ? (
          <span
            className={cn(
              "truncate text-[11.5px] tabular-nums",
              TONE_INK[status.tone],
              status.overdue && "font-semibold",
            )}
          >
            {status.label}
          </span>
        ) : null}
      </div>
    </li>
  );
}
