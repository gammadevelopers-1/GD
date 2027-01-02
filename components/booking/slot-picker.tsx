"use client";

import { useMemo, useState } from "react";
import { CalendarX2 } from "lucide-react";

import { TimezonePicker } from "@/components/booking/timezone-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  clockOf,
  dayKey,
  formatDateKey,
  formatTime,
} from "@/lib/booking/schedule";
import { cn } from "@/lib/utils";

const PARTS = [
  { label: "Morning", until: 12 },
  { label: "Afternoon", until: 17 },
  { label: "Evening", until: 24 },
] as const;

const toDate = (key: string) => {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
};

const toKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export function SlotPicker({
  slots,
  timezone,
  onTimezone,
  value,
  onChange,
}: {
  slots: string[];
  timezone: string;
  // Left out when everyone is in the same place.
  onTimezone?: (timezone: string) => void;
  value: string | null;
  onChange: (slot: string | null) => void;
}) {
  const days = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const slot of slots) {
      const key = dayKey(slot, timezone);
      map.set(key, [...(map.get(key) ?? []), slot]);
    }
    return map;
  }, [slots, timezone]);

  const keys = [...days.keys()];
  const [picked, setPicked] = useState<string | null>(null);
  const [month, setMonth] = useState<Date | null>(null);
  const day =
    (picked && days.has(picked) ? picked : null) ??
    (value ? dayKey(value, timezone) : null) ??
    keys[0] ??
    null;
  const times = day ? (days.get(day) ?? []) : [];

  if (!keys.length || !day) {
    return (
      <div className="border-line bg-ground/60 grid min-h-72 place-items-center rounded-[16px] border px-6 text-center">
        <div>
          <CalendarX2 className="text-dim mx-auto size-6" />
          <p className="text-ink mt-4 text-[16px] font-semibold">
            No free times right now
          </p>
          <p className="text-ink-soft mt-1.5 text-[14px]">
            Please check again soon, or email us.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-x-8 gap-y-7 md:grid-cols-[minmax(0,1fr)_228px]">
      <div>
        <Calendar
          mode="single"
          required
          selected={toDate(day)}
          onSelect={(date: Date | undefined) => {
            if (!date) return;
            setPicked(toKey(date));
            setMonth(date);
            onChange(null);
          }}
          month={month ?? toDate(day)}
          onMonthChange={setMonth}
          startMonth={toDate(keys[0])}
          endMonth={toDate(keys[keys.length - 1])}
          today={toDate(dayKey(new Date(), timezone))}
          weekStartsOn={1}
          showOutsideDays={false}
          disabled={(date) => !days.has(toKey(date))}
          className="w-full bg-transparent p-0 [--cell-radius:12px] [--cell-size:--spacing(10)]"
          classNames={{
            root: "w-full",
            month_caption:
              "flex h-10 items-center justify-start pl-1 font-display text-[19px] font-bold tracking-[-0.035em] text-ink",
            caption_label: "text-[19px] font-bold select-none",
            nav: "absolute top-0 right-0 flex items-center gap-1.5",
            button_previous:
              "border-line text-ink hover:border-line-strong hover:bg-ground aria-disabled:opacity-35 grid size-10 place-items-center rounded-full border bg-white transition-colors duration-200",
            button_next:
              "border-line text-ink hover:border-line-strong hover:bg-ground aria-disabled:opacity-35 grid size-10 place-items-center rounded-full border bg-white transition-colors duration-200",
            weekday:
              "flex-1 font-mono text-[10px] font-normal tracking-[0.12em] text-dim uppercase select-none",
            week: "mt-1.5 flex w-full gap-1.5",
            weekdays: "flex gap-1.5",
            day: "group/day relative aspect-square flex-1 p-0 text-center select-none",
            day_button:
              "size-full min-w-0 rounded-[12px] bg-green-tint/70 text-[15px] font-semibold text-ink tabular-nums transition-colors duration-150 hover:bg-brand/45 disabled:bg-transparent disabled:font-normal disabled:text-ink/30 disabled:opacity-100 data-[selected-single=true]:bg-ink data-[selected-single=true]:text-brand",
            today:
              "after:bg-green-ink after:absolute after:bottom-1.5 after:left-1/2 after:z-20 after:size-1 after:-translate-x-1/2 after:rounded-full",
            disabled: "",
          }}
        />
      </div>

      <div className="flex min-w-0 flex-col">
        {onTimezone ? (
          <TimezonePicker
            value={timezone}
            onChange={(zone) => {
              onTimezone(zone);
              setPicked(null);
              setMonth(null);
            }}
            className="mb-5 w-full"
          />
        ) : null}
        <p
          aria-live="polite"
          className={cn(
            "text-ink text-[14px] font-semibold tracking-[-0.01em]",
            !onTimezone && "md:flex md:h-10 md:items-center",
          )}
        >
          {formatDateKey(day)}
        </p>
        <div className="mt-1 md:max-h-[356px] md:overflow-y-auto md:pr-1.5">
          {PARTS.map((part, index) => {
            const from = index ? PARTS[index - 1].until : 0;
            const list = times.filter((slot) => {
              const hour = Number(clockOf(slot, timezone).slice(0, 2));
              return hour >= from && hour < part.until;
            });
            if (!list.length) return null;
            return (
              <div key={part.label} className="pt-3">
                <p className="t-eyebrow text-dim">{part.label}</p>
                <div className="mt-2.5 grid grid-cols-3 gap-2 md:grid-cols-2">
                  {list.map((slot) => {
                    const selected = slot === value;
                    return (
                      <Button
                        key={slot}
                        type="button"
                        variant="bare"
                        size="none"
                        aria-pressed={selected}
                        onClick={() => onChange(slot)}
                        className={cn(
                          "h-11 rounded-[11px] border transition-colors duration-150",
                          selected
                            ? "border-ink bg-ink text-brand"
                            : "border-line text-ink hover:border-green-ink hover:bg-green-tint/50 bg-white",
                        )}
                      >
                        <span className="text-[14px] font-semibold tabular-nums">
                          {formatTime(slot, timezone)}
                        </span>
                      </Button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
