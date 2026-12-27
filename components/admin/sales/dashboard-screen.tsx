import { HoverLink } from "@/components/admin/link-wait";
import { LinkGroup, WaitArea } from "@/components/admin/sales/nav";
import {
  Nothing,
  Panel,
  profileTile,
  profileTint,
  RING,
  SalesHeading,
} from "@/components/admin/sales/parts";
import { DashboardBodySkeleton } from "@/components/admin/sales/skeletons";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FUNNEL_STAGES, STAGE_LABEL } from "@/lib/sales/stages";
import { money, shortDay } from "@/lib/sales/status";
import type { LinkedinProfile, SalesDashboard } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const PATH = "/sales/dashboard";

export const RANGES = [
  { value: "30", label: "30 days", days: 30 },
  { value: "90", label: "90 days", days: 90 },
  { value: "365", label: "12 months", days: 365 },
  { value: "all", label: "All time", days: null },
] as const;

export type Range = (typeof RANGES)[number];

const count = (value: number) => value.toLocaleString("en-US");
const share = (part: number, whole: number) => {
  const percent = whole ? (part / whole) * 100 : 0;
  return percent > 0 && percent < 1 ? "<1%" : `${Math.round(percent)}%`;
};

export function DashboardScreen({
  data,
  range,
  profiles,
}: {
  data: SalesDashboard;
  range: Range;
  profiles: LinkedinProfile[];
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
    <div className="mx-auto max-w-6xl">
      <SalesHeading title="Dashboard">
        <LinkGroup
          label="Time range"
          items={RANGES.map((item) => ({
            label: item.label,
            active: item.value === range.value,
            href: item.value === "90" ? PATH : `${PATH}?range=${item.value}`,
          }))}
        />
      </SalesHeading>

      <WaitArea path={PATH} fallback={<DashboardBodySkeleton />}>
        <dl className="bg-muted grid grid-cols-2 gap-x-6 gap-y-5 rounded-2xl px-5 py-4 sm:px-6 lg:grid-cols-4">
          <Stat
            label="Meetings held"
            value={count(meetings.held)}
            note={
              finished
                ? `${share(meetings.held, finished)} joined`
                : `${count(meetings.upcoming)} coming up`
            }
          />
          <Stat label="Proposals sent" value={count(data.proposals)} />
          <Stat
            label="Won"
            value={count(wins.length)}
            tone={wins.length ? "good" : undefined}
            note={value || undefined}
          />
          <Stat
            label="Overdue"
            value={count(data.overdueSteps)}
            tone={data.overdueSteps ? "bad" : undefined}
            note={
              meetings.notesDue
                ? `${count(meetings.notesDue)} ${meetings.notesDue === 1 ? "meeting" : "meetings"} to mark done`
                : undefined
            }
          />
        </dl>

        <h2 className="mt-9 mb-3 text-base leading-6 font-semibold tracking-[-0.01em]">
          How far leads get
        </h2>
        <Funnel rows={data.funnel} profiles={profiles} />

        <div className="mt-9 grid items-start gap-5 lg:grid-cols-2">
          <Panel soft title="Meetings each week">
            <Weeks weeks={data.weeks} />
          </Panel>
          <Panel soft title="Won">
            {wins.length ? (
              <ul className="divide-border -my-1 divide-y">
                {wins.map((win) => (
                  <li
                    key={win.id}
                    className="relative flex items-center justify-between gap-4 py-2.5"
                  >
                    <div className="min-w-0">
                      <HoverLink
                        href={`/sales/people/${win.id}`}
                        className={cn(
                          "block truncate rounded text-sm font-medium underline-offset-4 after:absolute after:inset-0 hover:underline",
                          RING,
                        )}
                      >
                        {win.company || win.fullName}
                      </HoverLink>
                      <p className="text-muted-foreground truncate text-[13px]">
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
      </WaitArea>
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
  note,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad";
  note?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-muted-foreground order-2 text-[13px] leading-[18px]">
        {label}
      </dt>
      <dd
        className={cn(
          "order-1 text-2xl leading-8 font-semibold tracking-[-0.02em] tabular-nums",
          tone === "good" && "text-gd-green-deep",
          tone === "bad" && "text-destructive",
        )}
      >
        {value}
      </dd>
      {note ? (
        <dd className="text-muted-foreground order-3 text-[13px] leading-[18px] tabular-nums">
          {note}
        </dd>
      ) : null}
    </div>
  );
}

function Funnel({
  rows,
  profiles,
}: {
  rows: SalesDashboard["funnel"];
  profiles: LinkedinProfile[];
}) {
  if (!rows.length) return <Nothing>No leads added in this time.</Nothing>;
  const total = FUNNEL_STAGES.map((_, index) =>
    rows.reduce((sum, row) => sum + row.reached[index], 0),
  );
  const list = [
    ...rows.map((row) => ({
      key: row.id ?? "none",
      name: row.name ?? "No profile",
      profile: profiles.find((item) => item.id === row.id),
      reached: row.reached,
    })),
    ...(rows.length > 1
      ? [
          {
            key: "total",
            name: "All profiles",
            profile: undefined,
            reached: total,
          },
        ]
      : []),
  ];

  return (
    <Table className="min-w-[900px] table-fixed border-separate border-spacing-y-1.5">
      <TableHeader className="[&_tr]:border-0">
        <TableRow className="border-0 hover:bg-transparent">
          <TableHead className="text-muted-foreground h-8 w-[20%] pl-4 text-xs font-normal">
            Profile
          </TableHead>
          {FUNNEL_STAGES.map((stage) => (
            <TableHead
              key={stage}
              className="text-muted-foreground h-8 text-xs font-normal"
            >
              {STAGE_LABEL[stage]}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {list.map((row) => (
          <TableRow key={row.key} className="border-0 hover:bg-transparent">
            <TableCell
              className={cn(
                "rounded-l-xl py-2.5 pl-4",
                row.profile ? profileTint(row.profile.color) : "bg-muted",
              )}
            >
              <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
                {row.profile ? (
                  <span
                    aria-hidden
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      profileTile(row.profile.color),
                    )}
                  />
                ) : null}
                <span className="truncate" title={row.name}>
                  {row.name}
                </span>
              </span>
            </TableCell>
            {row.reached.map((value, index) => (
              <TableCell
                key={FUNNEL_STAGES[index]}
                className={cn(
                  "py-2.5 tabular-nums last:rounded-r-xl",
                  row.profile ? profileTint(row.profile.color) : "bg-muted",
                )}
              >
                <span
                  className={cn(
                    "block text-[15px] leading-5",
                    value ? "font-medium" : "text-muted-foreground",
                  )}
                >
                  {count(value)}
                </span>
                <span className="text-muted-foreground block h-4 text-xs leading-4">
                  {index && value ? share(value, row.reached[0]) : ""}
                </span>
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function Weeks({ weeks }: { weeks: SalesDashboard["weeks"] }) {
  const used = weeks.filter((week) => week.held + week.noShow);
  if (!used.length)
    return <Nothing>No finished meetings in the last 8 weeks.</Nothing>;

  return (
    <table className="-my-1 w-full table-fixed text-sm tabular-nums">
      <thead>
        <tr className="text-muted-foreground text-left text-[13px]">
          <th className="pb-1 font-normal">Week of</th>
          <th className="pb-1 font-normal">Held</th>
          <th className="pb-1 font-normal">Missed</th>
        </tr>
      </thead>
      <tbody className="divide-border divide-y">
        {used.toReversed().map((week) => (
          <tr key={week.startsOn}>
            <td className="py-2">{shortDay(week.startsOn)}</td>
            <td className="py-2 font-medium">{week.held}</td>
            <td className={cn("py-2", !week.noShow && "text-muted-foreground")}>
              {week.noShow}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
