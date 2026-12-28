"use client";

import { useState } from "react";

import { AttendanceDialog } from "@/components/admin/attendance/attendance-dialog";
import { Face } from "@/components/admin/team/team-list";
import {
  FOCUS_RING,
  PANEL,
  TONE_INK,
  TONE_SOFT,
  type Tone,
} from "@/lib/admin-ui";
import { lateText, TEAM_ZONE, type MarkedDay } from "@/lib/attendance/days";
import { formatTime } from "@/lib/booking/schedule";
import { clockLabel } from "@/lib/sales/week";
import { cn } from "@/lib/utils";

export type DayRow = {
  id: string;
  fullName: string;
  photo: string | null;
  isActive: boolean;
  jobTitle: string | null;
  availableFrom: string | null;
  mark: MarkedDay | null;
  state: "present" | "late" | "off" | "absent" | "waiting" | "rest";
  // Minutes past their time, for someone who has not marked today.
  overdue: number;
};

const COLUMNS =
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 md:grid-cols-[minmax(0,1fr)_8rem_8rem_minmax(0,14rem)]";

const TONE: Record<DayRow["state"], Tone> = {
  present: "ok",
  late: "warning",
  off: "info",
  absent: "danger",
  waiting: "muted",
  rest: "muted",
};

// The whole team on one day. A row opens the calendar of that person.
export function TeamDay({
  rows,
  day,
  today,
}: {
  rows: DayRow[];
  day: string;
  today: string;
}) {
  const [open, setOpen] = useState<DayRow | null>(null);
  const count = (state: DayRow["state"]) =>
    rows.filter((row) => row.state === state).length;
  const facts = [
    {
      label: "Present",
      value: count("present") + count("late"),
      tone: "ok" as Tone,
    },
    { label: "Late", value: count("late"), tone: "warning" as Tone },
    { label: "Off", value: count("off"), tone: "info" as Tone },
    day === today
      ? { label: "Not marked", value: count("waiting"), tone: null }
      : { label: "Absent", value: count("absent"), tone: "danger" as Tone },
  ];

  return (
    <>
      <dl className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {facts.map(({ label, value, tone }) => (
          <div key={label} className={cn(PANEL, "rounded-2xl p-4")}>
            <dt className="text-muted-foreground text-[13px]">{label}</dt>
            <dd
              className={cn(
                "mt-1 text-2xl leading-8 font-semibold tabular-nums",
                value > 0 && tone && TONE_INK[tone],
              )}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <div className={cn(PANEL, "overflow-hidden bg-white")}>
        <div
          className={cn(
            COLUMNS,
            "text-muted-foreground hidden border-b border-black/[0.07] py-2.5 text-xs md:grid",
          )}
        >
          <span>Name</span>
          <span>Available from</span>
          <span>Marked at</span>
          <span>Status</span>
        </div>
        <ul className="divide-y divide-black/[0.06]">
          {rows.map((row) => {
            const from = row.availableFrom
              ? clockLabel(row.availableFrom)
              : "Not set";
            const came =
              row.mark?.status === "present" && row.mark.cameAt
                ? formatTime(row.mark.cameAt, TEAM_ZONE)
                : null;
            return (
              <li key={row.id}>
                <button
                  type="button"
                  onClick={() => setOpen(row)}
                  className={cn(
                    COLUMNS,
                    "w-full py-3 text-left text-[13px] tabular-nums transition-colors duration-150 hover:bg-black/[0.025]",
                    FOCUS_RING,
                    "focus-visible:ring-inset",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Face member={row} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">
                        {row.fullName}
                      </span>
                      <span className="text-muted-foreground block truncate max-md:hidden">
                        {row.jobTitle}
                      </span>
                      <span className="text-muted-foreground block truncate md:hidden">
                        {[
                          came,
                          row.availableFrom
                            ? `${came ? "from" : "From"} ${from}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(", ") || "No time set"}
                      </span>
                    </span>
                  </span>
                  <span
                    className={cn(
                      "hidden md:block",
                      !row.availableFrom && "text-muted-foreground",
                    )}
                  >
                    {from}
                  </span>
                  <span className="hidden md:block">{came}</span>
                  <Status row={row} />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {open ? (
        <AttendanceDialog
          person={open}
          today={today}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}

function Status({
  row: { state, mark, availableFrom, overdue },
}: {
  row: DayRow;
}) {
  const label = {
    present: availableFrom ? "On time" : "Present",
    late: `Late by ${lateText(mark?.lateBy ?? 0)}`,
    off: "Off",
    absent: "Absent",
    waiting: "Not marked",
    rest: "Not a working day",
  }[state];
  const tone = state === "waiting" && overdue ? "warning" : TONE[state];
  return (
    <span className="min-w-0 max-md:text-right">
      <span
        className={cn(
          "inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
          TONE_SOFT[tone],
        )}
      >
        {label}
      </span>
      {mark?.note ? (
        <span className="text-muted-foreground mt-0.5 block truncate text-xs max-md:max-w-36">
          {mark.note}
        </span>
      ) : null}
    </span>
  );
}
