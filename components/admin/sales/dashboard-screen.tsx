import Link from "next/link";
import {
  CalendarCheck,
  Handshake,
  ListChecks,
  Trophy,
  type LucideIcon,
} from "lucide-react";

import {
  Crumbs,
  Nothing,
  Panel,
  SalesHeading,
  LinkGroup,
} from "@/components/admin/sales/parts";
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
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
        <LinkGroup
          label="Time range"
          items={RANGES.map((item) => ({
            label: item.label,
            active: item.value === range.value,
            href:
              item.value === "90"
                ? "/sales/dashboard"
                : `/sales/dashboard?range=${item.value}`,
          }))}
        />
      </SalesHeading>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Meetings held"
          value={count(meetings.held)}
          icon={CalendarCheck}
          note={
            finished
              ? `${share(meetings.held, finished)}% joined, ${count(meetings.upcoming)} coming up`
              : `${count(meetings.upcoming)} coming up`
          }
        />
        <Stat
          label="Proposals sent"
          value={count(data.proposals)}
          icon={Handshake}
        />
        <Stat
          label="Won"
          value={count(wins.length)}
          icon={Trophy}
          tone={wins.length ? "good" : undefined}
          note={value || undefined}
        />
        <Stat
          label="Overdue next steps"
          value={count(data.overdueSteps)}
          icon={ListChecks}
          tone={data.overdueSteps ? "bad" : undefined}
          note={
            meetings.notesDue
              ? `${count(meetings.notesDue)} ${meetings.notesDue === 1 ? "meeting" : "meetings"} to mark done`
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
            <ul className="divide-border -my-1 divide-y">
              {wins.map((win) => (
                <li
                  key={win.id}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/sales/people/${win.id}`}
                      className="focus-visible:ring-ring/50 block truncate rounded text-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
                    >
                      {win.company || win.fullName}
                    </Link>
                    <p className="text-muted-foreground truncate text-xs">
                      {[win.service, win.profile, shortDay(win.wonOn)]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">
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

function Stat({
  label,
  value,
  icon: Icon,
  tone,
  note,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  tone?: "good" | "bad";
  note?: string;
}) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle
          className={cn(
            "text-2xl! font-semibold tabular-nums",
            tone === "good" && "text-gd-green-ink",
            tone === "bad" && "text-destructive",
          )}
        >
          {value}
        </CardTitle>
        <CardAction>
          <Icon className="text-muted-foreground size-4" />
        </CardAction>
      </CardHeader>
      {note ? (
        <CardContent className="text-muted-foreground text-xs">
          {note}
        </CardContent>
      ) : null}
    </Card>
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
    <Table className="min-w-[860px]">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Profile</TableHead>
          {FUNNEL_STAGES.map((stage) => (
            <TableHead key={stage}>{STAGE_LABEL[stage]}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {list.map((row) => (
          <TableRow
            key={row.key}
            className={cn(
              "border-border hover:bg-transparent",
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
                        className="focus-visible:ring-ring/50 w-18 rounded outline-none focus-visible:ring-3"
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
      <div className="text-foreground mb-4 flex gap-4 text-xs">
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
        <div className="text-muted-foreground relative h-40 text-xs tabular-nums">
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
                tick ? "border-border" : "border-black/20",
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
                    className="focus-visible:ring-ring/50 hover:bg-muted flex h-full flex-col items-center justify-end gap-0.5 rounded-lg outline-none focus-visible:ring-3"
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
          className="text-muted-foreground mt-2 grid text-center text-xs tabular-nums"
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
