"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CalendarClock, ExternalLink, Video } from "lucide-react";

import { Pill } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { FOCUS_RING, PANEL } from "@/lib/admin-ui";
import {
  clockOf,
  dayKey,
  formatDateKey,
  formatRange,
  formatShortDay,
  formatTime,
  weekdayOf,
  zoneOffset,
  type Interval,
} from "@/lib/booking/schedule";
import type { Call, SalesSettings } from "@/lib/sales/types";
import {
  DAY_MINUTES,
  freeOf,
  hourLabel,
  minutesOf,
  placeDay,
  slotAt,
  spanOn,
} from "@/lib/sales/week";
import { cn } from "@/lib/utils";

const HOUR = 52;
const STEP = 30;
const px = (minutes: number) => (minutes / 60) * HOUR;

const EVENT = {
  booked: "bg-blue-600 text-white hover:bg-blue-700",
  done: "bg-gd-green/15 text-gd-green-ink hover:bg-gd-green/25",
  no_show: "bg-orange-500/15 text-orange-900 hover:bg-orange-500/25",
  cancelled: "bg-black/[0.05] text-black/50 line-through",
} as const;

export function WeekView({
  days,
  selected,
  today,
  now,
  settings,
  meetings,
  busy,
  host,
  draft,
  movingId,
  onSlot,
  onOpenDay,
  onMove,
}: {
  days: string[];
  selected: string;
  today: string;
  now: number;
  settings: Pick<SalesSettings, "timezone" | "workDays" | "dayFrom" | "dayTo">;
  meetings: Call[];
  busy: Interval[];
  host: string;
  draft: Interval | null;
  movingId: string | null;
  onSlot: (startsAt: string) => void;
  onOpenDay: (day: string) => void;
  onMove: (call: Call) => void;
}) {
  const { timezone } = settings;
  const scroller = useRef<HTMLDivElement>(null);
  const [clock, setClock] = useState(now);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const start = minutesOf(settings.dayFrom);
    const current = minutesOf(clockOf(Date.now(), timezone));
    const showNow = days.includes(today) && current > start + 240;
    box.scrollTop = px(Math.max(0, (showNow ? current - 120 : start) - 30));
  }, [days, today, settings.dayFrom, timezone]);

  const nowDay = dayKey(clock, timezone);
  const nowMinutes = minutesOf(clockOf(clock, timezone));
  const from = minutesOf(settings.dayFrom);
  const to = minutesOf(settings.dayTo);
  const offHours: [number, number][] =
    to > from
      ? [
          [0, from],
          [to, DAY_MINUTES],
        ]
      : [[to, from]];
  const hidden = (day: string) => day !== selected && "hidden md:flex";
  const elsewhere = freeOf(
    busy,
    meetings.filter((call) => call.status !== "cancelled"),
  );

  return (
    <div className={cn(PANEL, "overflow-hidden bg-white")}>
      <div className="flex [scrollbar-gutter:stable] overflow-hidden border-b border-black/[0.08]">
        <div className="flex w-14 shrink-0 items-end justify-end pr-2 pb-2 text-[10px] text-black/45 tabular-nums">
          {zoneOffset(new Date(clock), timezone)}
        </div>
        {days.map((day) => {
          const isToday = day === nowDay;
          return (
            <div
              key={day}
              className={cn(
                "min-w-0 flex-1 flex-col items-center gap-1 border-l border-black/[0.07] pt-2.5 pb-2",
                hidden(day) || "flex",
              )}
            >
              <span
                className={cn(
                  "font-mono text-[10px] tracking-[0.14em] uppercase",
                  isToday ? "text-gd-green-deep" : "text-black/50",
                )}
              >
                {formatDateKey(day, { weekday: "short" })}
              </span>
              <Button
                type="button"
                variant="bare"
                size="none"
                onClick={() => onOpenDay(day)}
                aria-label={`Open ${formatDateKey(day)}`}
                className={cn(
                  "font-display grid size-10 place-items-center rounded-full text-[1.35rem]! font-medium! tracking-[-0.03em] tabular-nums transition-colors",
                  FOCUS_RING,
                  isToday
                    ? "bg-gd-green-deep hover:bg-gd-green-ink text-white"
                    : "text-black/80 hover:bg-black/[0.06]",
                )}
              >
                {Number(day.slice(8))}
              </Button>
            </div>
          );
        })}
      </div>

      <div
        ref={scroller}
        className="relative h-[max(28rem,calc(100dvh-15rem))] [scrollbar-gutter:stable] overflow-y-auto"
      >
        <div className="relative flex" style={{ height: px(DAY_MINUTES) }}>
          <div className="relative w-14 shrink-0" aria-hidden>
            {Array.from({ length: 23 }, (_, index) => index + 1).map((hour) => (
              <span
                key={hour}
                className="absolute right-2 -translate-y-1/2 text-[10.5px] whitespace-nowrap text-black/45 tabular-nums"
                style={{ top: px(hour * 60) }}
              >
                {hourLabel(hour)}
              </span>
            ))}
          </div>

          <div
            className="pointer-events-none absolute inset-y-0 right-0 left-14"
            aria-hidden
          >
            {Array.from({ length: 23 }, (_, index) => index + 1).map((hour) => (
              <div
                key={hour}
                className="absolute inset-x-0 border-t border-black/[0.07]"
                style={{ top: px(hour * 60) }}
              />
            ))}
          </div>

          {days.map((day) => {
            const workday = settings.workDays.includes(weekdayOf(day));
            const placed = placeDay(meetings, day, timezone);
            const past =
              day < nowDay ? DAY_MINUTES : day === nowDay ? nowMinutes : 0;
            const draftHere =
              draft && dayKey(draft.startsAt, timezone) === day ? draft : null;
            return (
              <div
                key={day}
                className={cn(
                  "relative min-w-0 flex-1 border-l border-black/[0.07]",
                  hidden(day) || "block",
                  !workday && "bg-black/[0.025]",
                )}
              >
                {workday
                  ? offHours.map(([start, end]) => (
                      <div
                        key={start}
                        aria-hidden
                        className="absolute inset-x-0 bg-black/[0.025]"
                        style={{ top: px(start), height: px(end - start) }}
                      />
                    ))
                  : null}

                {Array.from(
                  { length: DAY_MINUTES / STEP },
                  (_, index) => index * STEP,
                )
                  .filter((start) => start + STEP > past)
                  .map((start) => {
                    const at = slotAt(day, Math.max(start, 0), timezone);
                    return (
                      <Button
                        key={start}
                        type="button"
                        variant="bare"
                        size="none"
                        tabIndex={-1}
                        aria-label={`Book ${formatShortDay(at, timezone)}, ${formatTime(at, timezone)}`}
                        onClick={() =>
                          onSlot(
                            start < past
                              ? slotAt(day, Math.ceil(past / 15) * 15, timezone)
                              : at,
                          )
                        }
                        className="group absolute inset-x-0.5 justify-start rounded-md px-2 text-[11px]! font-medium! text-transparent hover:bg-blue-600/[0.07] hover:text-blue-900"
                        style={{ top: px(start) + 1, height: px(STEP) - 2 }}
                      >
                        {formatTime(at, timezone)}
                      </Button>
                    );
                  })}

                {elsewhere.map((block) => {
                  const span = spanOn(block, day, timezone);
                  if (!span) return null;
                  return (
                    <div
                      key={block.startsAt}
                      title={`${host} is busy in Google Calendar`}
                      className="absolute inset-x-1 z-[5] overflow-hidden rounded-md border border-black/[0.08] bg-white bg-[repeating-linear-gradient(135deg,rgba(0,0,0,0.045)_0_6px,transparent_6px_12px)] px-2 py-1 text-[11px] leading-tight font-medium text-black/50"
                      style={{
                        top: px(span.top) + 1,
                        height: Math.max(18, px(span.end - span.top) - 2),
                      }}
                    >
                      Busy
                    </div>
                  );
                })}

                {placed.map((item) => (
                  <EventBlock
                    key={item.call.id}
                    item={item}
                    timezone={timezone}
                    now={clock}
                    moving={item.call.id === movingId}
                    onMove={onMove}
                  />
                ))}

                {draftHere ? (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-1 z-20 truncate rounded-md border-2 border-blue-600 bg-blue-600/[0.12] px-2 py-0.5 text-[11.5px] leading-tight font-semibold whitespace-nowrap text-blue-900 shadow-[0_6px_16px_-8px_rgba(37,99,235,0.6)]"
                    style={{
                      top: px(minutesOf(clockOf(draftHere.startsAt, timezone))),
                      height: Math.max(
                        22,
                        px(
                          (new Date(draftHere.endsAt).getTime() -
                            new Date(draftHere.startsAt).getTime()) /
                            60_000,
                        ),
                      ),
                    }}
                  >
                    {formatTime(draftHere.startsAt, timezone)}
                  </div>
                ) : null}

                {day === nowDay ? (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 z-30 flex items-center"
                    style={{ top: px(nowMinutes) - 6 }}
                  >
                    <span className="-ml-1.5 size-3 rounded-full bg-red-600" />
                    <span className="h-0.5 flex-1 bg-red-600" />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function EventBlock({
  item,
  timezone,
  now,
  moving,
  onMove,
}: {
  item: ReturnType<typeof placeDay>[number];
  timezone: string;
  now: number;
  moving: boolean;
  onMove: (call: Call) => void;
}) {
  const { call } = item;
  const height = px(item.end - item.top);
  const tall = height >= 40;
  const over = new Date(call.endsAt).getTime() <= now;
  const width = 100 / item.columns;
  const name = call.name || "No name";

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="bare"
          size="none"
          className={cn(
            "absolute z-10 flex-col items-start justify-start overflow-hidden rounded-md border border-white px-2 py-1 text-left text-[11.5px]! leading-tight transition-colors",
            FOCUS_RING,
            EVENT[call.status],
            call.status === "booked" && over && "opacity-60",
            moving &&
              "border-2 border-dashed border-blue-700 bg-white text-blue-900 opacity-100 hover:bg-white",
          )}
          style={{
            top: px(item.top) + 1,
            height: Math.max(20, height - 2),
            left: `calc(${item.column * width}% + 2px)`,
            width: `calc(${width}% - 6px)`,
          }}
        >
          {tall ? (
            <>
              <span className="w-full truncate font-semibold">{name}</span>
              <span className="w-full truncate tabular-nums opacity-85">
                {formatRange(call, timezone)}
              </span>
            </>
          ) : (
            <span className="w-full truncate">
              <span className="font-semibold">{name}</span>,{" "}
              <span className="tabular-nums">
                {formatTime(call.startsAt, timezone)}
              </span>
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 rounded-2xl p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-display text-[1.15rem] leading-tight font-semibold tracking-[-0.03em] break-words">
              {name}
            </p>
            {call.company ? (
              <p className="mt-0.5 text-[12.5px] text-black/60">
                {call.company}
              </p>
            ) : null}
          </div>
          <StatusPill call={call} now={now} />
        </div>
        <p className="mt-3 text-[13px] text-black/75 tabular-nums">
          {formatShortDay(call.startsAt, timezone)},{" "}
          {formatRange(call, timezone)}
        </p>
        {call.bookedBy ? (
          <p className="mt-1 text-[12px] text-black/50">
            Booked by {call.bookedBy}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            asChild
            variant="admin-cta"
            size="admin-sm"
            className="text-[12.5px]"
          >
            <Link href={`/sales/meetings/${call.id}`}>
              <ExternalLink className="size-3.5" />
              Open meeting
            </Link>
          </Button>
          {call.status === "booked" && call.meetUrl && !over ? (
            <Button
              asChild
              variant="admin-secondary"
              size="admin-sm"
              className="text-[12.5px]"
            >
              <a href={call.meetUrl} target="_blank" rel="noreferrer">
                <Video className="size-3.5" />
                Join Meet
              </a>
            </Button>
          ) : null}
          {call.status === "booked" && !over ? (
            <Button
              type="button"
              variant="admin-secondary"
              size="admin-sm"
              onClick={() => onMove(call)}
              className="text-[12.5px]!"
            >
              <CalendarClock className="size-3.5" />
              Reschedule
            </Button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function StatusPill({ call, now }: { call: Call; now: number }) {
  if (call.status === "done") return <Pill tone="ok">Done</Pill>;
  if (call.status === "no_show") return <Pill tone="warning">No show</Pill>;
  if (call.status === "cancelled") return <Pill tone="muted">Cancelled</Pill>;
  if (new Date(call.endsAt).getTime() <= now)
    return <Pill tone="danger">Notes due</Pill>;
  if (new Date(call.startsAt).getTime() <= now)
    return <Pill tone="ok">Happening now</Pill>;
  return <Pill tone="info">Booked</Pill>;
}
