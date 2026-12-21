"use client";

import { useState } from "react";
import { CalendarDays } from "lucide-react";

import { parseDate, serialiseDate } from "@/components/common/form-date-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { weekKey, weekRange } from "@/lib/work/tasks";

export type DayRange = { from: string; to: string } | null;

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

function shift(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function short(day: string, withMonth = true) {
  const [, month, date] = day.split("-").map(Number);
  return withMonth ? `${date} ${MONTHS[month - 1]}` : String(date);
}

export function presets(today: string) {
  const [year, month] = today.split("-").map(Number);
  const monthStart = `${today.slice(0, 7)}-01`;
  const nextMonth = new Date(Date.UTC(year, month, 1))
    .toISOString()
    .slice(0, 10);
  return [
    { label: "Today", range: { from: today, to: today } },
    { label: "This week", range: weekRange(weekKey(today))! },
    { label: "Last week", range: weekRange(weekKey(shift(today, -7)))! },
    { label: "Next week", range: weekRange(weekKey(shift(today, 7)))! },
    {
      label: "This month",
      range: { from: monthStart, to: shift(nextMonth, -1) },
    },
    { label: "All dates", range: null },
  ] as { label: string; range: DayRange }[];
}

export function same(a: DayRange, b: DayRange) {
  return (
    a === b || (a !== null && b !== null && a.from === b.from && a.to === b.to)
  );
}

export function rangeLabel(range: DayRange, today: string) {
  if (!range) return "All dates";
  const days =
    range.from === range.to
      ? short(range.from)
      : range.from.slice(0, 7) === range.to.slice(0, 7)
        ? `${short(range.from, false)} - ${short(range.to)}`
        : `${short(range.from)} - ${short(range.to)}`;
  const named = presets(today).find((item) => same(item.range, range));
  return named ? `${named.label} · ${days}` : days;
}

export function DateRangePicker({
  range,
  today,
  onChange,
  className,
}: {
  range: DayRange;
  today: string;
  onChange: (range: DayRange) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<string | null>(null);

  const selected = start
    ? { from: parseDate(start), to: undefined }
    : range
      ? { from: parseDate(range.from), to: parseDate(range.to) }
      : undefined;

  function choose(next: DayRange) {
    setStart(null);
    setOpen(false);
    onChange(next);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setStart(null);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="lg"
          aria-label={`Dates: ${rangeLabel(range, today)}`}
          className={cn("border-input justify-start font-normal", className)}
        >
          <CalendarDays data-icon="inline-start" />
          <span className="truncate">{rangeLabel(range, today)}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={12}
        className="flex w-auto flex-col gap-0 p-0 sm:flex-row"
      >
        <div className="grid grid-cols-3 gap-0.5 border-b p-2 sm:flex sm:flex-col sm:border-r sm:border-b-0">
          {presets(today).map((item) => (
            <Button
              key={item.label}
              type="button"
              variant={same(item.range, range) ? "secondary" : "ghost"}
              size="sm"
              className="justify-start"
              onClick={() => choose(item.range)}
            >
              {item.label}
            </Button>
          ))}
        </div>
        <Calendar
          mode="range"
          selected={selected}
          defaultMonth={parseDate(start ?? range?.from ?? today)}
          weekStartsOn={1}
          onSelect={(_, day) => {
            const picked = serialiseDate(day);
            if (!start) {
              setStart(picked);
              return;
            }
            choose(
              start <= picked
                ? { from: start, to: picked }
                : { from: picked, to: start },
            );
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
