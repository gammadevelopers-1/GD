"use client";

import { useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

import { parseDate, serialiseDate } from "@/components/common/form-date-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { dayLabel, isoWeek, weekKey, weekRange } from "@/lib/work/tasks";

export type DayRange = { from: string; to: string } | null;

const ALL = "All dates";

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
    { label: ALL, range: null },
  ] as { label: string; range: DayRange }[];
}

function same(a: DayRange, b: DayRange) {
  return (
    a === b || (a !== null && b !== null && a.from === b.from && a.to === b.to)
  );
}

function daysOf({ from, to }: { from: string; to: string }, today: string) {
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  const year = (day: string) =>
    day.slice(0, 4) === today.slice(0, 4) ? "" : ` ${day.slice(0, 4)}`;
  if (from === to) return `${short(from)}${year(from)}`;
  return sameMonth
    ? `${short(from, false)} - ${short(to)}${year(to)}`
    : `${short(from)}${year(from)} - ${short(to)}${year(to)}`;
}

// The week number, when the range is one whole week.
function wholeWeek(range: DayRange) {
  if (!range) return null;
  const key = weekKey(range.from);
  return same(weekRange(key), range) ? key : null;
}

const named = (range: DayRange, today: string) =>
  presets(today).find((item) => same(item.range, range));

export function rangeLabel(range: DayRange, today: string, any = ALL) {
  if (!range) return any;
  const days = daysOf(range, today);
  if (wholeWeek(range)) return `Week ${isoWeek(range.from).week} · ${days}`;
  const preset = named(range, today);
  return preset ? `${preset.label} · ${days}` : days;
}

type Side = "from" | "to";
type Picking = Record<Side, string | null>;

// What the two dates become when this day is clicked.
function withDay(picking: Picking, side: Side, day: string): Picking {
  const next = { ...picking, [side]: day };
  if (next.from && next.to && next.from > next.to) {
    // An end before the start becomes the start. A start after the end asks for a new end.
    if (side === "to") next.to = next.from;
    else next.to = null;
    next.from = day;
  }
  return next;
}

// Also over the grey of today.
const BAND = "bg-gd-green/20! rounded-none";

// The start and end day are solid green, the days between are light green.
const RANGE_LOOK = cn(
  "[&_td_button]:transition-none",
  "[&_[data-selected-single=true]]:bg-gd-green! [&_[data-selected-single=true]]:text-white! [&_[data-selected-single=true]]:font-semibold",
  "[&_[data-range-start=true]]:bg-gd-green! [&_[data-range-start=true]]:text-white! [&_[data-range-start=true]]:font-semibold",
  "[&_[data-range-end=true]]:bg-gd-green! [&_[data-range-end=true]]:text-white! [&_[data-range-end=true]]:font-semibold",
  "[&_[data-range-middle=true]]:text-gd-green-ink! [&_[data-range-middle=true]]:bg-transparent!",
);
// The day under the mouse, not clicked yet.
const NEAR_LOOK =
  "[&>button[data-day]]:bg-gd-green/45! [&>button[data-day]]:text-foreground! [&>button[data-day]]:rounded-(--cell-radius)! [&>button[data-day]]:ring-gd-green [&>button[data-day]]:ring-1 [&>button[data-day]]:ring-inset";

export function DateRangePicker({
  range,
  today,
  onChange,
  any = ALL,
  className,
}: {
  range: DayRange;
  today: string;
  onChange: (range: DayRange) => void;
  // What no dates means here.
  any?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const label = rangeLabel(range, today, any);

  function choose(next: DayRange) {
    setOpen(false);
    onChange(next);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="lg"
          aria-label={`Dates: ${label}`}
          className={cn("border-input justify-start font-normal", className)}
        >
          <CalendarDays data-icon="inline-start" />
          <span className="truncate">{label}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={12}
        className="flex w-auto flex-col gap-0 p-0 sm:flex-row"
      >
        <div className="border-border grid grid-cols-3 gap-0.5 border-b p-2 sm:flex sm:flex-col sm:border-r sm:border-b-0">
          {presets(today).map((item) => (
            <Button
              key={item.label}
              type="button"
              variant={same(item.range, range) ? "secondary" : "ghost"}
              size="sm"
              className="justify-start max-md:h-9"
              onClick={() => choose(item.range)}
            >
              {item.range ? item.label : any}
            </Button>
          ))}
        </div>
        <Tabs
          defaultValue={wholeWeek(range) ? "week" : "dates"}
          className="w-68 flex-col gap-2 p-2 max-sm:mx-auto"
        >
          <TabsList className="h-8 w-full max-md:h-10!">
            <TabsTrigger value="dates">Dates</TabsTrigger>
            <TabsTrigger value="week">Week number</TabsTrigger>
          </TabsList>
          <TabsContent value="dates">
            <Days
              range={range}
              today={today}
              onChange={onChange}
              onDone={() => setOpen(false)}
            />
          </TabsContent>
          <TabsContent value="week">
            <Weeks range={range} today={today} onPick={choose} />
          </TabsContent>
        </Tabs>
      </PopoverContent>
    </Popover>
  );
}

// A click on the calendar fills the start or the end date, whichever is chosen.
function Days({
  range,
  today,
  onChange,
  onDone,
}: {
  range: DayRange;
  today: string;
  onChange: (range: DayRange) => void;
  onDone: () => void;
}) {
  const [picking, setPicking] = useState<Picking>({
    from: range?.from ?? null,
    to: range?.to ?? null,
  });
  const [side, setSide] = useState<Side>("from");
  const [month, setMonth] = useState(parseDate(range?.from ?? today));
  // The day under the mouse, so the dates show before the click.
  const [near, setNear] = useState<string | null>(null);
  const shown = near ? withDay(picking, side, near) : picking;
  const { from, to } = shown;

  function pick(day: string) {
    const next = withDay(picking, side, day);
    setNear(null);
    setPicking(next);
    const other = side === "from" ? "to" : "from";
    if (next.from && next.to) onChange({ from: next.from, to: next.to });
    if (side === "to" && next.from) onDone();
    else setSide(other);
  }

  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-2 gap-2">
        {(["from", "to"] as const).map((name) => {
          const day = shown[name];
          const label = name === "from" ? "Start date" : "End date";
          const active = side === name;
          return (
            <button
              key={name}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setSide(name);
                if (day) setMonth(parseDate(day));
              }}
              className={cn(
                "rounded-lg border px-2.5 py-1.5 text-left transition-colors duration-150",
                active
                  ? "border-gd-green bg-gd-green/14 ring-gd-green/30 ring-2"
                  : "border-input hover:bg-black/[0.03]",
              )}
            >
              <span
                className={cn(
                  "block text-[11px] leading-4",
                  active
                    ? "text-gd-green-ink font-medium"
                    : "text-muted-foreground",
                )}
              >
                {label}
              </span>
              <span
                className={cn(
                  "block text-[13px] leading-5 whitespace-nowrap",
                  day ? "font-medium" : "text-muted-foreground",
                  day !== picking[name] && "text-gd-green-ink",
                )}
              >
                {day ? `${dayLabel(day)} ${day.slice(2, 4)}` : "Pick a day"}
              </span>
            </button>
          );
        })}
      </div>
      {/* Cleared only outside the calendar, the gaps between rows would make it flicker. */}
      <div onMouseLeave={() => setNear(null)}>
        <Calendar
          mode="range"
          selected={
            from || to
              ? {
                  from: parseDate(from ?? to!),
                  to: from && to ? parseDate(to) : undefined,
                }
              : undefined
          }
          month={month}
          onMonthChange={setMonth}
          weekStartsOn={1}
          fixedWeeks
          onSelect={(_, day) => pick(serialiseDate(day))}
          onDayMouseEnter={(day) => setNear(serialiseDate(day))}
          onDayFocus={(day) => setNear(serialiseDate(day))}
          onDayBlur={() => setNear(null)}
          modifiers={near ? { near: parseDate(near)! } : undefined}
          modifiersClassNames={{ near: NEAR_LOOK }}
          className={cn("w-full p-0", RANGE_LOOK)}
          classNames={{
            root: "w-full",
            range_start: cn(BAND, "rounded-l-(--cell-radius)"),
            range_middle: BAND,
            range_end: cn(BAND, "rounded-r-(--cell-radius)"),
          }}
        />
      </div>
    </div>
  );
}

export function Weeks({
  range,
  today,
  onPick,
  past = false,
}: {
  range: DayRange;
  today: string;
  onPick: (range: { from: string; to: string }) => void;
  // Only weeks that have started.
  past?: boolean;
}) {
  const chosen = wholeWeek(range);
  const now = weekKey(today);
  const start = chosen ?? now;
  const [year, setYear] = useState(Number(start.slice(0, 4)));
  const [near, setNear] = useState<string | null>(null);
  // 28 December is always in the last week of its year.
  const count = isoWeek(`${year}-12-28`).week;
  const shown = near ?? (start.startsWith(String(year)) ? start : null);
  const days = shown ? weekRange(shown) : null;

  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Year before"
          onClick={() => setYear(year - 1)}
        >
          <ChevronLeft />
        </Button>
        <span className="text-sm font-medium tabular-nums">{year}</span>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Year after"
          disabled={past && year >= isoWeek(today).year}
          onClick={() => setYear(year + 1)}
        >
          <ChevronRight />
        </Button>
      </div>
      <div
        className="grid grid-cols-7 gap-0.5"
        onPointerLeave={() => setNear(null)}
      >
        {Array.from({ length: count }, (_, index) => {
          const key = `${year}-W${String(index + 1).padStart(2, "0")}`;
          const week = weekRange(key)!;
          return (
            <Button
              key={key}
              type="button"
              variant={
                key === chosen ? "default" : key === now ? "secondary" : "ghost"
              }
              size="icon-sm"
              aria-label={`Week ${index + 1}, ${dayLabel(week.from)} to ${dayLabel(week.to)}`}
              aria-pressed={key === chosen}
              disabled={past && week.from > today}
              className="h-7 w-full font-normal tabular-nums max-md:h-9"
              onPointerEnter={() => setNear(key)}
              onFocus={() => setNear(key)}
              onClick={() => onPick(week)}
            >
              {index + 1}
            </Button>
          );
        })}
      </div>
      <p className="text-muted-foreground h-5 text-center text-[13px] tabular-nums">
        {shown && days
          ? `Week ${Number(shown.slice(6))} · ${dayLabel(days.from)} to ${dayLabel(days.to)}`
          : null}
      </p>
    </div>
  );
}
