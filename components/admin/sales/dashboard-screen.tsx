import Link from "next/link";
import { CalendarCheck, Handshake, ListChecks, Trophy } from "lucide-react";

import { KpiCard } from "@/components/admin/kpi-card";
import {
  Crumbs,
  Nothing,
  Panel,
  SalesHeading,
} from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { addDays } from "@/lib/booking/schedule";
import { FUNNEL_STAGES, STAGE_LABEL } from "@/lib/sales/stages";
import { money, shortDay } from "@/lib/sales/status";
import type { SalesDashboard } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

export const RANGES = [
  { value: "30", label: "30 days", days: 30 },
  { value: "90", label: "90 days", days: 90 },
  { value: "365", label: "12 months", days: 365 },
  { value: "all", label: "All time", days: null },
] as const;

export type Range = (typeof RANGES)[number];

const count = (value: number) => value.toLocaleString("en-US");
const share = (part: number, whole: number) =>
  whole ? Math.round((part / whole) * 100) : 0;

export function DashboardScreen({
  data,
  range,
}: {
  data: SalesDashboard;
  range: Range;
}) {
  const { meetings, wins } = data;
  const totals = new Map<string, number>();
  for (const win of wins)
    totals.set(win.currency, (totals.get(win.currency) ?? 0) + win.value);
  const value = [...totals]
    .sort((a, b) => b[1] - a[1])
    .map(([currency, sum]) => money(sum, currency))
    .join(" + ");
  const finished = meetings.held + meetings.noShow;

  return (
    <div className="mx-auto max-w-[1280px]">
      <Crumbs
        items={[{ label: "Sales", href: "/sales" }, { label: "Dashboard" }]}
      />
      <SalesHeading title="Sales dashboard">
        <div
          role="group"
          aria-label="Time range"
          className="flex rounded-xl border border-black/[0.08] bg-white p-1"
        >
          {RANGES.map((item) => {
            const active = item.value === range.value;
            return (
              <Button
                key={item.value}
                asChild
                variant="bare"
                size="none"
                className={cn(
                  "focus-visible:ring-gd-green/40 h-7 rounded-lg px-2.5 text-[12.5px] focus-visible:ring-2 sm:px-3",
                  active
                    ? "bg-gd-panel-dark font-semibold text-white"
                    : "text-black/60 hover:text-black",
                )}
              >
                <Link
                  href={
                    item.value === "90"
                      ? "/sales/dashboard"
                      : `/sales/dashboard?range=${item.value}`
                  }
                  aria-current={active ? "page" : undefined}
                  scroll={false}
                >
                  {item.label}
                </Link>
              </Button>
            );
          })}
        </div>
      </SalesHeading>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          label="Meetings held"
          value={count(meetings.held)}
          icon={CalendarCheck}
          note={
            finished
              ? `${share(meetings.held, finished)}% joined, ${count(meetings.upcoming)} coming up`
              : `${count(meetings.upcoming)} coming up`
          }
        />
        <KpiCard
          label="Proposals sent"
          value={count(data.proposals)}
          icon={Handshake}
        />
        <KpiCard
          label="Won"
          value={count(wins.length)}
          icon={Trophy}
          tone={wins.length ? "money" : "neutral"}
          note={value || undefined}
        />
        <KpiCard
          label="Overdue next steps"
          value={count(data.overdueSteps)}
          icon={ListChecks}
          tone={data.overdueSteps ? "danger" : "neutral"}
          note={
            meetings.notesDue
              ? `${count(meetings.notesDue)} ${meetings.notesDue === 1 ? "meeting" : "meetings"} waiting for notes`
              : undefined
          }
        />
      </div>

      <Panel title="Funnel by LinkedIn profile" className="mt-4">
        <Funnel rows={data.funnel} />
      </Panel>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Meetings each week">
          <Weeks weeks={data.weeks} />
        </Panel>
        <Panel title="Won">
          {wins.length ? (
            <ul className="-my-1 divide-y divide-black/[0.06]">
              {wins.map((win) => (
                <li
                  key={win.id}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/sales/people/${win.id}`}
                      className="focus-visible:ring-gd-green/40 block truncate rounded text-[13px] font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
                    >
                      {win.company || win.fullName}
                    </Link>
                    <p className="truncate text-[12px] text-black/55">
                      {[win.service, win.profile, shortDay(win.wonOn)]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  </div>
                  <span className="shrink-0 text-[13px] font-semibold tabular-nums">
                    {money(win.value, win.currency)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Nothing>No wins in this time.</Nothing>
          )}
        </Panel>
      </div>
    </div>
  );
}

function Funnel({ rows }: { rows: SalesDashboard["funnel"] }) {
  if (!rows.length) return <Nothing>No leads added in this time.</Nothing>;
  const total = FUNNEL_STAGES.map((_, index) =>
    rows.reduce((sum, row) => sum + row.reached[index], 0),
  );
  const list = [
    ...rows.map((row) => ({
      key: row.id ?? "none",
      name: row.name ?? "No profile set",
      reached: row.reached,
      total: false,
    })),
    ...(rows.length > 1
      ? [{ key: "total", name: "All profiles", reached: total, total: true }]
      : []),
  ];

  return (
    <Table className="min-w-[860px] text-[13px]">
      <TableHeader>
        <TableRow className="border-black/[0.07] hover:bg-transparent">
          <TableHead className="text-[12px] font-medium text-black/55">
            Profile
          </TableHead>
          {FUNNEL_STAGES.map((stage) => (
            <TableHead
              key={stage}
              className="text-[12px] font-medium text-black/55"
            >
              {STAGE_LABEL[stage]}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {list.map((row) => (
          <TableRow
            key={row.key}
            className={cn(
              "border-black/[0.06] hover:bg-transparent",
              row.total && "font-semibold",
            )}
          >
            <TableCell className="max-w-44 truncate py-3">{row.name}</TableCell>
            {row.reached.map((value, index) => {
              const percent = share(value, row.reached[0]);
              return (
                <TableCell key={FUNNEL_STAGES[index]} className="py-3">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div
                        tabIndex={0}
                        className="focus-visible:ring-gd-green/40 w-18 rounded focus-visible:ring-2 focus-visible:outline-none"
                      >
                        <span className="tabular-nums">{count(value)}</span>
                        <span
                          aria-hidden
                          className="bg-gd-green-edge/12 mt-1.5 block h-2 rounded-r"
                        >
                          <span
                            className="bg-gd-green-edge block h-2 rounded-r"
                            style={{ width: `${percent}%` }}
                          />
                        </span>
                      </div>
                    </TooltipTrigger>
                    <TooltipContent>
                      {percent}% of {row.name} leads reached{" "}
                      {STAGE_LABEL[FUNNEL_STAGES[index]]}
                    </TooltipContent>
                  </Tooltip>
                </TableCell>
              );
            })}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function Weeks({ weeks }: { weeks: SalesDashboard["weeks"] }) {
  const most = Math.max(...weeks.map((week) => week.held + week.noShow));
  if (!most)
    return <Nothing>No finished meetings in the last 8 weeks.</Nothing>;
  const top = Math.max(4, Math.ceil(most / 2) * 2);

  return (
    <div>
      <div className="mb-4 flex gap-4 text-[12px] text-black/65">
        <span className="flex items-center gap-1.5">
          <span className="bg-gd-green-edge size-2.5 rounded-[3px]" />
          Held
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px] bg-amber-600" />
          No show
        </span>
      </div>
      <div className="grid grid-cols-[1.5rem_minmax(0,1fr)]">
        <div className="relative h-40 text-[11px] text-black/50 tabular-nums">
          {[top, top / 2, 0].map((tick) => (
            <span
              key={tick}
              className="absolute -translate-y-1/2"
              style={{ top: `${100 - (tick / top) * 100}%` }}
            >
              {tick}
            </span>
          ))}
        </div>
        <div className="relative h-40">
          {[top, top / 2, 0].map((tick) => (
            <span
              key={tick}
              aria-hidden
              className={cn(
                "absolute inset-x-0 border-t",
                tick ? "border-black/[0.06]" : "border-black/20",
              )}
              style={{ top: `${100 - (tick / top) * 100}%` }}
            />
          ))}
          <div
            className="absolute inset-0 grid"
            style={{
              gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))`,
            }}
          >
            {weeks.map((week) => (
              <Tooltip key={week.startsOn}>
                <TooltipTrigger asChild>
                  <div
                    tabIndex={0}
                    aria-label={`${shortDay(week.startsOn)} to ${shortDay(addDays(week.startsOn, 6))}: ${week.held} held, ${week.noShow} no show`}
                    className="focus-visible:ring-gd-green/40 flex h-full flex-col items-center justify-end gap-0.5 rounded-lg hover:bg-black/[0.03] focus-visible:ring-2 focus-visible:outline-none"
                  >
                    {week.noShow ? (
                      <span
                        className="w-5 rounded-t bg-amber-600"
                        style={{ height: `${(week.noShow / top) * 100}%` }}
                      />
                    ) : null}
                    {week.held ? (
                      <span
                        className={cn(
                          "bg-gd-green-edge w-5",
                          !week.noShow && "rounded-t",
                        )}
                        style={{ height: `${(week.held / top) * 100}%` }}
                      />
                    ) : null}
                  </div>
                </TooltipTrigger>
                <TooltipContent>
                  {shortDay(week.startsOn)} to{" "}
                  {shortDay(addDays(week.startsOn, 6))}: {week.held} held,{" "}
                  {week.noShow} no show
                </TooltipContent>
              </Tooltip>
            ))}
          </div>
        </div>
        <span />
        <div
          className="mt-2 grid text-center text-[11px] text-black/50 tabular-nums"
          style={{
            gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))`,
          }}
        >
          {weeks.map((week) => (
            <span key={week.startsOn}>{shortDay(week.startsOn)}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
