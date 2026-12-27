"use client";

import { useEffect, useOptimistic, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Flame, Plus } from "lucide-react";

import { saveStep } from "@/app/(admin)/sales/actions";
import { useCanChange, WriteOnly } from "@/components/admin/can-change";
import { HoverLink } from "@/components/admin/link-wait";
import { rowOpen } from "@/components/admin/row-open";
import { FormDialog } from "@/components/admin/sales/controls";
import { FilterBar } from "@/components/admin/sales/filter-bar";
import { type Quick, StageCell } from "@/components/admin/sales/lead-cells";
import {
  PersonLink,
  ROW_LINE,
  useScreen,
} from "@/components/admin/sales/lead-rows";
import { keepWalk } from "@/components/admin/sales/lead-walk";
import { useGo, WaitArea } from "@/components/admin/sales/nav";
import { PageTurn } from "@/components/admin/sales/pager";
import {
  Blank,
  profileTile,
  RING,
  SalesHeading,
} from "@/components/admin/sales/parts";
import { LeadRowsSkeleton } from "@/components/admin/sales/skeletons";
import { useMoveLead } from "@/components/admin/sales/use-move-lead";
import { useSave } from "@/components/admin/sales/use-save";
import { useTick } from "@/components/admin/sales/use-tick";
import { WarmForm } from "@/components/admin/sales/warm-form";
import { parseDate, serialiseDate } from "@/components/common/form-date-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { dayKey } from "@/lib/booking/schedule";
import { filterParams, PAGE_SIZE, type LeadFilters } from "@/lib/sales/filters";
import { dueLabel, shortDay } from "@/lib/sales/status";
import type { SalesOptions, WarmLead } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const PATH = "/sales/warm";

const COLUMNS = [
  ["Name", ""],
  ["Stage", "w-[15%]"],
  ["Last meeting", "w-[13%]"],
  ["Next follow up", "w-[19%]"],
  ["Came from", "w-[19%]"],
  ["Owner", "w-[11%] pr-3"],
] as const;

const linkTo = (filters: LeadFilters, page = 1) => {
  const params = filterParams(filters);
  if (page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `${PATH}?${text}` : PATH;
};

export function WarmScreen({
  leads,
  total,
  overdue,
  page,
  filters,
  options,
  everyone,
}: {
  leads: WarmLead[];
  total: number;
  overdue: number;
  page: number;
  filters: LeadFilters;
  options: SalesOptions;
  everyone: boolean;
}) {
  const router = useRouter();
  const go = useGo();
  const screen = useScreen();
  const canChange = useCanChange();
  const [adding, setAdding] = useState(false);
  const { save } = useSave();
  const { move, dialog } = useMoveLead();
  const quick: Quick = (work, notice, soon) =>
    save(work, { notice, soon, loud: true });

  const filtered = filterParams(filters).size > 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const start = (page - 1) * PAGE_SIZE;
  const ids = leads.map((lead) => lead.id).join();
  const back = linkTo(filters, page);
  const onward = page < pages ? linkTo(filters, page + 1) : null;
  useEffect(() => {
    keepWalk({
      ids: ids ? ids.split(",") : [],
      back,
      start,
      total,
      next: onward,
      label: "Warm leads",
    });
  }, [ids, back, start, total, onward]);

  const cells = (lead: WarmLead) => ({
    stage: (
      <StageCell
        lead={lead}
        today={options.today}
        quick={quick}
        onMove={move}
      />
    ),
    met: <MetCell lead={lead} timezone={options.settings.timezone} />,
    next: <NextCell lead={lead} today={options.today} />,
    from: <FromCell lead={lead} options={options} />,
  });

  return (
    <div className="mx-auto max-w-6xl">
      <SalesHeading
        title="Warm leads"
        below={
          <>
            {total.toLocaleString("en-US")} {total === 1 ? "person" : "people"}
            {overdue && filters.follow !== "overdue" ? (
              <HoverLink
                href={linkTo({ ...filters, follow: "overdue" })}
                className={cn(
                  "text-destructive ml-3 rounded underline underline-offset-4",
                  RING,
                )}
              >
                {overdue.toLocaleString("en-US")} overdue
              </HoverLink>
            ) : null}
          </>
        }
      >
        <WriteOnly>
          <Button
            type="button"
            variant="admin-cta"
            size="lg"
            onClick={() => setAdding(true)}
          >
            <Plus data-icon="inline-start" />
            Add person
          </Button>
        </WriteOnly>
      </SalesHeading>

      {leads.length || filtered ? (
        <FilterBar
          path={PATH}
          label="Warm leads"
          filters={filters}
          options={options}
          everyone={everyone}
        />
      ) : null}

      <WaitArea path={PATH} fallback={<LeadRowsSkeleton />}>
        {leads.length ? (
          <>
            {screen !== "phone" ? (
              <div className="-mx-3 hidden md:block">
                <Table className="min-w-[56rem] table-fixed">
                  <TableHeader className="[&_tr]:border-0">
                    <TableRow className={cn(ROW_LINE, "hover:bg-transparent")}>
                      {COLUMNS.map(([head, width], index) => (
                        <TableHead
                          key={head}
                          className={cn(
                            "text-muted-foreground text-[13px] font-normal",
                            index === 0 && "pl-3",
                            width,
                          )}
                        >
                          {head}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {leads.map((lead) => {
                      const cell = cells(lead);
                      return (
                        <TableRow
                          key={lead.id}
                          {...rowOpen}
                          className={cn(
                            ROW_LINE,
                            "hover:bg-muted has-aria-expanded:bg-muted cursor-pointer",
                          )}
                        >
                          <TableCell className="py-2.5 pl-3">
                            <PersonLink lead={lead} />
                          </TableCell>
                          <TableCell>{cell.stage}</TableCell>
                          <TableCell>{cell.met}</TableCell>
                          <TableCell>{cell.next}</TableCell>
                          <TableCell>{cell.from}</TableCell>
                          <TableCell className="text-muted-foreground truncate pr-3 text-[13px]">
                            {lead.owner}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            ) : null}

            {screen !== "desk" ? (
              <ul className="divide-border divide-y md:hidden">
                {leads.map((lead) => {
                  const cell = cells(lead);
                  return (
                    <li
                      key={lead.id}
                      {...rowOpen}
                      className="cursor-pointer space-y-2 py-3.5"
                    >
                      <PersonLink lead={lead} />
                      {cell.next}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        {cell.stage}
                        {lead.lastMeeting ? (
                          <span className="text-muted-foreground flex items-center gap-1.5 text-[13px]">
                            Met {cell.met}
                          </span>
                        ) : null}
                      </div>
                      <div className="flex items-end justify-between gap-4">
                        {cell.from}
                        <span className="text-muted-foreground shrink-0 text-[13px] leading-[18px]">
                          {lead.owner}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : null}

            {total > PAGE_SIZE ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <span className="text-muted-foreground text-[13px] tabular-nums">
                  {start + 1} to {start + leads.length} of{" "}
                  {total.toLocaleString("en-US")}
                </span>
                <PageTurn
                  page={page}
                  pages={pages}
                  onTurn={(to) => {
                    window.scrollTo({ top: 0 });
                    go(linkTo(filters, to));
                  }}
                />
              </div>
            ) : null}
          </>
        ) : (
          <Blank
            icon={Flame}
            title={filtered ? "No one matches" : "No warm leads yet"}
            text={
              filtered
                ? "Change or clear the filters."
                : canChange
                  ? "Everyone you had a meeting with shows up here. You can add someone yourself too."
                  : "Everyone we had a meeting with shows up here."
            }
          />
        )}
      </WaitArea>

      {dialog}
      <FormDialog
        open={adding}
        onClose={() => setAdding(false)}
        title="Add person"
        wide
      >
        <WarmForm
          options={options}
          onDone={(id) => router.push(`/sales/people/${id}`)}
          onCancel={() => setAdding(false)}
        />
      </FormDialog>
    </div>
  );
}

function MetCell({ lead, timezone }: { lead: WarmLead; timezone: string }) {
  if (!lead.lastMeeting)
    return <span className="text-muted-foreground text-[13px]">None</span>;
  return (
    <HoverLink
      href={`/sales/meetings/${lead.lastMeeting.id}`}
      className={cn(
        "rounded text-[13px] tabular-nums underline-offset-4 hover:underline",
        RING,
      )}
    >
      {shortDay(dayKey(lead.lastMeeting.startsAt, timezone))}
    </HoverLink>
  );
}

function FromCell({
  lead,
  options,
}: {
  lead: WarmLead;
  options: SalesOptions;
}) {
  const profile = options.profiles.find((item) => item.id === lead.profileId);
  return (
    <div className="min-w-0 text-[13px] leading-[18px]">
      <span className="block truncate">
        {lead.campaign ?? (
          <span className="text-muted-foreground">No campaign</span>
        )}
      </span>
      {profile ? (
        <span className="text-muted-foreground flex min-w-0 items-center gap-1.5">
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
  );
}

function NextCell({ lead, today }: { lead: WarmLead; today: string }) {
  const { next } = lead;
  const [open, setOpen] = useState(false);
  const canChange = useCanChange();
  const { pending: saving, save } = useSave();
  const [dueOn, showDue] = useOptimistic(next?.dueOn ?? null);
  const {
    pending: ticking,
    done,
    finish,
  } = useTick({
    id: next?.id ?? "",
    personId: lead.id,
    name: lead.fullName,
  });
  const pending = saving || ticking;
  const late = Boolean(dueOn && dueOn < today);
  const name = lead.fullName || "this lead";
  const when = dueOn ? dueLabel(dueOn, today) : next ? "No date" : null;

  const pick = (date: string) =>
    save(
      () =>
        saveStep({
          id: next?.id ?? null,
          personId: lead.id,
          meetingId: next?.meetingId ?? null,
          title: next?.title ?? "Follow up",
          who: next?.side === "theirs" ? "theirs" : (next?.ownerId ?? null),
          was: next?.ownerId,
          dueOn: date,
        }),
      {
        soon: () => showDue(date),
        notice: `Follow up on ${shortDay(date)}`,
        loud: true,
      },
    );

  if (!canChange && !when)
    return <span className="text-muted-foreground text-[13px]">Not set</span>;

  return (
    <div
      className={cn(
        "flex min-w-0 items-start gap-2 transition-opacity duration-150",
        pending && "opacity-70",
      )}
    >
      {next ? (
        <Checkbox
          checked={done}
          disabled={pending || !canChange}
          aria-label={`Mark ${next.title} with ${name} done`}
          onCheckedChange={() => finish()}
          className="mt-[5px]"
        />
      ) : null}
      <div className="min-w-0">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              disabled={!canChange || pending}
              aria-label={
                when
                  ? `Follow up with ${name}: ${when}`
                  : `Set a follow up with ${name}`
              }
              className={cn(
                "-mx-1.5 h-6 max-w-full justify-start gap-1.5 px-1.5 text-[13px] font-medium tabular-nums first-letter:uppercase disabled:opacity-100",
                !when && "text-muted-foreground font-normal",
                late && "text-destructive hover:text-destructive",
              )}
            >
              {when ? (
                <span className="inline-block first-letter:uppercase">
                  {when}
                </span>
              ) : (
                <>
                  <CalendarPlus className="size-3.5" />
                  Set follow up
                </>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            collisionPadding={12}
            className="w-auto p-0"
          >
            <Calendar
              mode="single"
              selected={parseDate(dueOn ?? "")}
              defaultMonth={parseDate(dueOn && !late ? dueOn : today)}
              disabled={{ before: parseDate(today) as Date }}
              onSelect={(date) => {
                setOpen(false);
                if (date) pick(serialiseDate(date));
              }}
            />
          </PopoverContent>
        </Popover>
        {next ? (
          <span
            title={next.title}
            className="text-muted-foreground block truncate text-xs"
          >
            {next.title}
          </span>
        ) : null}
      </div>
    </div>
  );
}
