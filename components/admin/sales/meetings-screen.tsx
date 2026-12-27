"use client";

import { CalendarPlus, Handshake, X } from "lucide-react";

import { useCanChange, useTab } from "@/components/admin/can-change";
import { markNoShow } from "@/app/(admin)/sales/actions";
import { HoverLink, WaitIcon } from "@/components/admin/link-wait";
import { ask } from "@/components/admin/sales/ask";
import { Choice } from "@/components/admin/sales/filter-bar";
import { ROW_LINE, useScreen } from "@/components/admin/sales/lead-rows";
import {
  LinkGroup,
  useGo,
  useGoal,
  WaitArea,
} from "@/components/admin/sales/nav";
import { PageTurn } from "@/components/admin/sales/pager";
import {
  Blank,
  RING,
  SalesHeading,
  StatusPill,
} from "@/components/admin/sales/parts";
import { LeadRowsSkeleton } from "@/components/admin/sales/skeletons";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatShortDay, formatTime } from "@/lib/booking/schedule";
import { useSearchScope } from "@/lib/hooks/use-search-scope";
import { PAGE_SIZE } from "@/lib/sales/filters";
import {
  MEETING_RESULTS,
  MEETING_TABS,
  meetingParams,
  NO_MEETING_FILTERS,
  readMeetingFilters,
  type MeetingFilters,
} from "@/lib/sales/meeting-filters";
import { DEALS } from "@/lib/sales/result";
import { dueLabel } from "@/lib/sales/status";
import type {
  MeetingList,
  MeetingRow,
  MeetingTab,
  SalesOptions,
} from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const PATH = "/sales/meetings";

const COLUMNS = [
  ["Lead", "w-[19%]"],
  ["Date", "w-[12%]"],
  ["Taken by", "w-[10%]"],
  ["Result", "w-[13%]"],
  ["Summary", "w-[18%]"],
  ["Next step", "w-[18%]"],
  ["Due", "w-[10%] pr-3"],
] as const;

const EMPTY: Record<MeetingTab, { title: string; text: string }> = {
  action: {
    title: "Nothing needs you",
    text: "Every meeting has a result and a next step.",
  },
  upcoming: {
    title: "No meetings coming up",
    text: "Booked meetings show up here.",
  },
  no_show: {
    title: "No missed meetings",
    text: "Leads who did not show up wait here for a new time.",
  },
  all: { title: "No meetings yet", text: "Booked meetings show up here." },
};

const pairs = (names: Record<string, string>) =>
  Object.entries(names).map(([id, name]) => ({ id, name }));

const linkTo = (tab: MeetingTab, filters: MeetingFilters, page = 1) => {
  const params = meetingParams(tab, filters);
  if (page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `${PATH}?${text}` : PATH;
};

export function MeetingsScreen({
  list,
  tab,
  page,
  filters: saved,
  options,
  everyone,
  now,
}: {
  list: MeetingList;
  tab: MeetingTab;
  page: number;
  filters: MeetingFilters;
  options: SalesOptions;
  // Only a Super Admin sees more than their own leads.
  everyone: boolean;
  now: number;
}) {
  const { rows, total, counts } = list;
  const { team, campaigns, today, settings } = options;
  const { timezone } = settings;
  const calendar = useTab("sales_calendar");
  const screen = useScreen();
  const go = useGo();
  const { goal } = useGoal(PATH);
  const filters = goal ? readMeetingFilters(Object.fromEntries(goal)) : saved;
  const apply = (change: Partial<MeetingFilters>) =>
    go(linkTo(tab, { ...filters, ...change }), true);

  useSearchScope({
    label: "Meetings",
    placeholder: "Name or company",
    value: saved.search,
    busy: goal !== null,
    search: (search) => apply({ search }),
  });

  const filtered = Object.values(filters).some(Boolean);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const start = (page - 1) * PAGE_SIZE;
  const empty = filtered
    ? { title: "No meetings match", text: "Change or clear the filters." }
    : EMPTY[tab];

  return (
    <div className="mx-auto max-w-6xl">
      <SalesHeading title="Meetings">
        {calendar.change ? (
          <Button asChild variant="admin-cta" size="lg">
            <HoverLink href="/sales/calendar" mark={false}>
              <WaitIcon icon={CalendarPlus} data-icon="inline-start" />
              Book meeting
            </HoverLink>
          </Button>
        ) : null}
      </SalesHeading>

      <div className="-mx-4 mb-3 [scrollbar-width:none] overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="w-fit">
          <LinkGroup
            label="Meetings"
            items={(Object.keys(MEETING_TABS) as MeetingTab[]).map((key) => ({
              href: linkTo(key, saved),
              label: counts[key]
                ? `${MEETING_TABS[key]} ${counts[key].toLocaleString("en-US")}`
                : MEETING_TABS[key],
              active: key === tab,
            }))}
          />
        </div>
      </div>

      <section
        aria-label="Filters"
        aria-busy={goal !== null}
        className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center"
      >
        {everyone ? (
          <Choice
            label="Person"
            value={filters.owner}
            onChange={(owner) => apply({ owner })}
            options={team}
          />
        ) : null}
        <Choice
          label="Campaign"
          value={filters.campaign}
          onChange={(campaign) => apply({ campaign })}
          options={campaigns.map((item) => ({
            id: item.id,
            name: item.name || "Untitled campaign",
          }))}
        />
        <Choice
          label="Taken by"
          value={filters.host}
          onChange={(host) => apply({ host })}
          options={team}
        />
        <Choice
          label="Result"
          value={filters.result}
          onChange={(result) =>
            apply({ result: result as MeetingFilters["result"] })
          }
          options={pairs(MEETING_RESULTS)}
        />
        <Choice
          label="Type"
          value={filters.kind}
          onChange={(kind) => apply({ kind: kind as MeetingFilters["kind"] })}
          options={pairs(DEALS)}
        />
        <Choice
          label="Next step"
          value={filters.noNext}
          onChange={(value) => apply({ noNext: value ? "yes" : null })}
          options={[{ id: "yes", name: "No next step" }]}
        />
        {filtered ? (
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className="max-sm:justify-self-start"
            onClick={() => apply(NO_MEETING_FILTERS)}
          >
            <X className="size-3.5" />
            Clear
          </Button>
        ) : null}
      </section>

      <WaitArea path={PATH} fallback={<LeadRowsSkeleton />}>
        {rows.length ? (
          <>
            {screen !== "phone" ? (
              <div className="-mx-3 hidden md:block">
                <Table className="min-w-[60rem] table-fixed">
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
                    {rows.map((row) => (
                      <TableRow
                        key={row.id}
                        className={cn(ROW_LINE, "hover:bg-muted")}
                      >
                        <TableCell className="py-2.5 pl-3">
                          <LeadCell row={row} />
                        </TableCell>
                        <TableCell>
                          <DateCell row={row} timezone={timezone} />
                        </TableCell>
                        <TableCell className="truncate text-[13px]">
                          {row.host}
                        </TableCell>
                        <TableCell>
                          <ResultCell row={row} now={now} />
                        </TableCell>
                        <TableCell>
                          <SummaryCell row={row} />
                        </TableCell>
                        <TableCell>
                          <NextCell row={row} />
                        </TableCell>
                        <TableCell className="pr-3">
                          <DueCell row={row} today={today} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : null}

            {screen !== "desk" ? (
              <ul className="divide-border divide-y md:hidden">
                {rows.map((row) => (
                  <li key={row.id} className="space-y-2 py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <LeadCell row={row} />
                      <StatusPill call={row} now={now} />
                    </div>
                    <p className="text-muted-foreground text-[13px] leading-[18px] tabular-nums">
                      {formatShortDay(row.startsAt, timezone)},{" "}
                      {formatTime(row.startsAt, timezone)}
                      {row.host ? `, with ${row.host}` : ""}
                    </p>
                    {row.notes ? <SummaryCell row={row} /> : null}
                    <div className="flex items-center justify-between gap-3">
                      <NextCell row={row} />
                      <DueCell row={row} today={today} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}

            {total > PAGE_SIZE ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <span className="text-muted-foreground text-[13px] tabular-nums">
                  {start + 1} to {start + rows.length} of{" "}
                  {total.toLocaleString("en-US")}
                </span>
                <PageTurn
                  page={page}
                  pages={pages}
                  onTurn={(to) => {
                    window.scrollTo({ top: 0 });
                    go(linkTo(tab, saved, to));
                  }}
                />
              </div>
            ) : null}
          </>
        ) : (
          <Blank icon={Handshake} {...empty} />
        )}
      </WaitArea>
    </div>
  );
}

function LeadCell({ row }: { row: MeetingRow }) {
  return (
    <div className="min-w-0">
      <HoverLink
        href={`/sales/people/${row.personId}`}
        className={cn(
          "block truncate rounded text-sm leading-5 font-medium underline-offset-4 hover:underline",
          RING,
        )}
      >
        {row.name || "No name"}
      </HoverLink>
      <span className="text-muted-foreground block truncate text-[13px] leading-[18px]">
        {[row.company, row.campaign].filter(Boolean).join(", ")}
      </span>
    </div>
  );
}

function DateCell({ row, timezone }: { row: MeetingRow; timezone: string }) {
  return (
    <HoverLink
      href={`/sales/meetings/${row.id}`}
      className={cn(
        "block rounded text-[13px] leading-[18px] tabular-nums underline-offset-4 hover:underline",
        RING,
      )}
    >
      <span className="block truncate">
        {formatShortDay(row.startsAt, timezone)}
      </span>
      <span className="text-muted-foreground block">
        {formatTime(row.startsAt, timezone)}
      </span>
    </HoverLink>
  );
}

function ResultCell({ row, now }: { row: MeetingRow; now: number }) {
  return (
    <div className="space-y-1">
      <StatusPill call={row} now={now} />
      {row.kind ? (
        <span className="text-muted-foreground block truncate text-[13px] leading-[18px]">
          {DEALS[row.kind]}
        </span>
      ) : null}
    </div>
  );
}

function SummaryCell({ row }: { row: MeetingRow }) {
  if (!row.notes) return null;
  return (
    <HoverLink
      href={`/sales/meetings/${row.id}`}
      title={row.notes}
      className={cn(
        "line-clamp-2 rounded text-[13px] leading-[18px] break-words whitespace-normal underline-offset-4 hover:underline",
        RING,
      )}
    >
      {row.notes}
    </HoverLink>
  );
}

function NextCell({ row }: { row: MeetingRow }) {
  const canChange = useCanChange();
  const calendar = useTab("sales_calendar");
  const { pending, save } = useSave();
  if (row.needsNow === "result") {
    if (!canChange) return null;
    if (row.canFill)
      return (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => ask({ kind: "result", id: row.id })}
        >
          Add the result
        </Button>
      );
    return row.status === "booked" ? (
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() =>
          save(() => markNoShow(row.id), {
            notice: "Marked as no show",
            loud: true,
          })
        }
      >
        {pending ? <Spinner data-icon="inline-start" /> : null}
        Didn&apos;t happen
      </Button>
    ) : (
      <span className="text-muted-foreground text-[13px]">
        Waiting for {row.host || "the host"}
      </span>
    );
  }
  if (row.needsNow === "next_step")
    return canChange ? (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="text-destructive"
        onClick={() =>
          ask({ kind: "next", lead: { id: row.personId, name: row.name } })
        }
      >
        Add next step
      </Button>
    ) : (
      <span className="text-destructive text-[13px]">No next step</span>
    );
  if (!row.next) return null;
  if (row.next.kind === "rebook" && calendar.change)
    return (
      <Button asChild variant="outline" size="sm">
        <HoverLink href={`/sales/calendar?person=${row.personId}`}>
          Reschedule
        </HoverLink>
      </Button>
    );
  return (
    <HoverLink
      href={`/sales/people/${row.personId}`}
      title={row.next.title}
      className={cn(
        "block min-w-0 rounded text-[13px] leading-[18px] underline-offset-4 hover:underline",
        RING,
      )}
    >
      <span className="line-clamp-2 break-words whitespace-normal">
        {row.next.title}
      </span>
      {row.next.owner ? (
        <span className="text-muted-foreground block truncate">
          {row.next.owner}
        </span>
      ) : null}
    </HoverLink>
  );
}

function DueCell({ row, today }: { row: MeetingRow; today: string }) {
  const due = row.needsNow === "result" ? null : row.next?.dueOn;
  if (!due) return null;
  return (
    <span
      className={cn(
        "block text-[13px] whitespace-nowrap tabular-nums first-letter:uppercase",
        due < today
          ? "text-destructive font-medium"
          : due === today
            ? "font-medium"
            : "text-muted-foreground",
      )}
    >
      {dueLabel(due, today)}
    </span>
  );
}
