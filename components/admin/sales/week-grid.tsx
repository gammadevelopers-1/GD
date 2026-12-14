"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  clockOf,
  dayKey,
  formatDateKey,
  formatTime,
} from "@/lib/booking/schedule";
import type { WeekCell, WeekGrid as Grid } from "@/lib/sales/week";
import { cn } from "@/lib/utils";

const CALL_STYLE = {
  booked: "bg-blue-600/14 text-blue-900 hover:bg-blue-600/20",
  done: "bg-gd-green/14 text-gd-green-ink hover:bg-gd-green/20",
  no_show: "bg-amber-500/20 text-amber-900 hover:bg-amber-500/30",
  cancelled: "",
} as const;

export function WeekGrid({
  grid,
  timezone,
  today,
  day,
  onDay,
  selected,
  selectedMinutes,
  onSelect,
}: {
  grid: Grid;
  timezone: string;
  today: string;
  day: string;
  onDay: (day: string) => void;
  selected: string | null;
  selectedMinutes: number;
  onSelect: (startsAt: string) => void;
}) {
  const columns = `4.25rem repeat(${grid.days.length}, minmax(0, 1fr))`;
  const from = selected ? new Date(selected).getTime() : 0;
  const isSelected = (cell: WeekCell) => {
    const at = new Date(cell.startsAt).getTime();
    return Boolean(selected) && at >= from && at < from + selectedMinutes * 6e4;
  };

  return (
    <div className="overflow-hidden rounded-[20px] border border-black/[0.07] bg-white">
      <div
        role="tablist"
        aria-label="Day"
        className="grid border-b border-black/[0.07] p-1.5 md:hidden"
        style={{
          gridTemplateColumns: `repeat(${grid.days.length}, minmax(0, 1fr))`,
        }}
      >
        {grid.days.map((item) => (
          <Button
            key={item}
            type="button"
            role="tab"
            aria-selected={item === day}
            variant="bare"
            size="none"
            onClick={() => onDay(item)}
            className={cn(
              "focus-visible:ring-gd-green/40 h-12 flex-col gap-0.5 rounded-xl focus-visible:ring-2",
              item === day ? "bg-gd-panel-dark text-white" : "text-black/60",
            )}
          >
            <span className="text-[11px] font-normal">
              {formatDateKey(item, { weekday: "short" })}
            </span>
            <span className="text-[14px] font-semibold tabular-nums">
              {formatDateKey(item, { day: "numeric" })}
            </span>
          </Button>
        ))}
      </div>

      <div
        className="hidden border-b border-black/[0.07] md:grid"
        style={{ gridTemplateColumns: columns }}
      >
        <span />
        {grid.days.map((item) => (
          <div
            key={item}
            className="flex items-baseline gap-1.5 border-l border-black/[0.06] px-3 py-2.5"
          >
            <span
              className={cn(
                "text-[13px] font-semibold",
                item === today ? "text-gd-green-deep" : "text-black/80",
              )}
            >
              {formatDateKey(item, { weekday: "short" })}
            </span>
            <span className="text-[12px] text-black/50 tabular-nums">
              {formatDateKey(item, { day: "numeric", month: "short" })}
            </span>
          </div>
        ))}
      </div>

      {grid.clocks.map((clock, row) => {
        const first = grid.cells[0]?.[row];
        const hour = clock.endsWith(":00") || row === 0;
        return (
          <div
            key={clock}
            className={cn(
              "grid grid-cols-[4.25rem_minmax(0,1fr)] md:[grid-template-columns:var(--week-columns)]",
              row ? "border-t" : "",
              hour ? "border-black/[0.08]" : "border-black/[0.04]",
            )}
            style={{ "--week-columns": columns } as React.CSSProperties}
          >
            <span className="px-3 pt-2 text-right text-[11px] whitespace-nowrap text-black/50 tabular-nums">
              {hour && first ? formatTime(first.startsAt, timezone) : ""}
            </span>
            {grid.cells.map((column, index) => (
              <div
                key={grid.days[index]}
                className={cn(
                  "h-11 min-w-0 border-l border-black/[0.06] p-[3px]",
                  grid.days[index] === day ? "block" : "hidden md:block",
                )}
              >
                <Cell
                  cell={column[row]}
                  timezone={timezone}
                  selected={isSelected(column[row])}
                  onSelect={onSelect}
                />
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function Cell({
  cell,
  timezone,
  selected,
  onSelect,
}: {
  cell: WeekCell;
  timezone: string;
  selected: boolean;
  onSelect: (startsAt: string) => void;
}) {
  if (cell.state === "call" && cell.call) {
    const { call } = cell;
    return (
      <Link
        href={`/sales/meetings/${call.id}`}
        title={`${call.name}, ${formatTime(call.startsAt, timezone)}`}
        className={cn(
          "focus-visible:ring-gd-green/40 flex size-full items-center overflow-hidden rounded-lg px-2 transition-colors focus-visible:ring-2 focus-visible:outline-none",
          CALL_STYLE[call.status],
        )}
      >
        {cell.first ? (
          <span className="truncate text-[12px] font-semibold">
            {call.name}
          </span>
        ) : (
          <span className="sr-only">{call.name}, continued</span>
        )}
      </Link>
    );
  }

  if (cell.state === "free") {
    const label = formatTime(cell.startsAt, timezone);
    return (
      <Button
        type="button"
        variant="bare"
        size="none"
        aria-pressed={selected}
        aria-label={`${formatDateKey(dayKey(cell.startsAt, timezone))}, ${label}`}
        onClick={() => onSelect(cell.startsAt)}
        className={cn(
          "group focus-visible:ring-gd-green/40 size-full rounded-lg border px-2 text-[12px]! focus-visible:ring-2",
          selected
            ? "border-dashed border-blue-700 bg-blue-600/[0.06] font-semibold! text-blue-900"
            : "hover:border-gd-green/40 hover:bg-gd-green/[0.07] border-transparent text-transparent hover:text-black/70 focus-visible:text-black/70",
        )}
      >
        {selected ? "Selected" : label}
      </Button>
    );
  }

  return (
    <div
      className={cn(
        "flex size-full items-center rounded-lg px-2 text-[12px]",
        selected && "border border-dashed border-blue-700 bg-blue-600/[0.06]",
        cell.state === "busy" && "bg-black/[0.07] text-black/55",
        cell.state === "past" && "bg-black/[0.02]",
      )}
    >
      {cell.state === "busy" ? (
        "Busy"
      ) : (
        <span className="sr-only">
          {clockOf(cell.startsAt, timezone)} not free
        </span>
      )}
    </div>
  );
}
