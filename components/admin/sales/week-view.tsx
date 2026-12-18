"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CalendarClock, CalendarX2, ExternalLink, Video } from "lucide-react";

import { StepRow } from "@/components/admin/sales/steps";
import { Pill } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { FOCUS_RING, PANEL } from "@/lib/admin-ui";
import {
  addDays,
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
import { stepLine } from "@/lib/sales/status";
import type {
  Call,
  GoogleItem,
  SalesMember,
  SalesSettings,
  Step,
} from "@/lib/sales/types";
import {
  DAY_MINUTES,
  hourLabel,
  minutesOf,
  placeDay,
  slotAt,
  type Placed,
} from "@/lib/sales/week";
import { cn } from "@/lib/utils";

const STEP = 30;
const scaled = (hour: number) => (minutes: number) => (minutes / 60) * hour;

type Entry = Interval & { id: string; call?: Call; event?: GoogleItem };

const EVENT = {
  booked: "bg-blue-600 text-white hover:bg-blue-700",
  done: "bg-gd-green/15 text-gd-green-ink hover:bg-gd-green/25",
  no_show: "bg-orange-500/15 text-orange-900 hover:bg-orange-500/25",
  cancelled: "bg-black/[0.05] text-black/50 line-through",
} as const;

export function WeekView({
  className,
  days,
  selected,
  now,
  settings,
  meetings,
  steps,
  team,
  today,
  outside,
  draft,
  movingId,
  onSlot,
  onOpenDay,
  onMove,
  onMoveEvent,
  onDrop,
  onCancel,
}: {
  className?: string;
  days: string[];
  selected: string;
  now: number;
  settings: Pick<SalesSettings, "timezone" | "workDays" | "dayFrom" | "dayTo">;
  meetings: Call[];
  steps: Step[];
  team: SalesMember[];
  today: string;
  outside: GoogleItem[];
  draft: Interval | null;
  movingId: string | null;
  onSlot: (startsAt: string) => void;
  onOpenDay: (day: string) => void;
  onMove: (call: Call) => void;
  onMoveEvent: (event: GoogleItem) => void;
  onDrop: (call: Call, startsAt: string) => void;
  onCancel: (call: Call) => void;
}) {
  const { timezone } = settings;
  const grid = useRef<HTMLDivElement>(null);
  const justDragged = useRef(false);
  const [drag, setDrag] = useState<{
    call: Call;
    day: string;
    minutes: number;
  } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const [clock, setClock] = useState(now);
  const [hour, setHour] = useState(52);
  const px = scaled(hour);
  const from = minutesOf(settings.dayFrom);
  const to = minutesOf(settings.dayTo);
  const span = (to > from ? to - from : DAY_MINUTES - from + to) + 60;

  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const fit = () =>
      setHour(
        Math.min(
          96,
          Math.max(
            52,
            Math.floor(
              (box.clientHeight - (head.current?.offsetHeight ?? 0)) /
                (span / 60),
            ),
          ),
        ),
      );
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => observer.disconnect();
  }, [span]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    box.scrollTop = Math.max(0, ((from - 30) / 60) * hour);
  }, [days, from, hour]);

  const nowDay = dayKey(clock, timezone);
  const nowMinutes = minutesOf(clockOf(clock, timezone));
  const offHours: [number, number][] =
    to > from
      ? [
          [0, from],
          [to, DAY_MINUTES],
        ]
      : [[to, from]];
  const hidden = (day: string) => day !== selected && "hidden md:flex";
  const startDrag = (call: Call, event: React.PointerEvent) => {
    const box = grid.current;
    if (!box || event.button !== 0 || event.pointerType !== "mouse") return;
    const length =
      (new Date(call.endsAt).getTime() - new Date(call.startsAt).getTime()) /
      60_000;
    const grab =
      ((event.clientY - box.getBoundingClientRect().top) / hour) * 60 -
      minutesOf(clockOf(call.startsAt, timezone));
    const fromX = event.clientX;
    const fromY = event.clientY;
    let moved = false;
    let last: { day: string; minutes: number } | null = null;

    const spot = (x: number, y: number) => {
      const columns = [
        ...box.querySelectorAll<HTMLElement>("[data-day]"),
      ].filter((column) => column.getBoundingClientRect().width > 0);
      if (!columns.length) return null;
      const column =
        columns.find((item) => {
          const rect = item.getBoundingClientRect();
          return x >= rect.left && x < rect.right;
        }) ??
        (x < columns[0].getBoundingClientRect().left
          ? columns[0]
          : columns[columns.length - 1]);
      const raw = ((y - box.getBoundingClientRect().top) / hour) * 60 - grab;
      const minutes = Math.min(
        DAY_MINUTES - length,
        Math.max(0, Math.round(raw / 15) * 15),
      );
      return { day: column.dataset.day ?? "", minutes };
    };
    const move = (next: PointerEvent) => {
      if (!moved && Math.hypot(next.clientX - fromX, next.clientY - fromY) < 5)
        return;
      moved = true;
      last = spot(next.clientX, next.clientY);
      if (last) setDrag({ call, ...last });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (!moved) return;
      justDragged.current = true;
      window.setTimeout(() => {
        justDragged.current = false;
      }, 0);
      setDrag(null);
      if (!last?.day) return;
      const at = slotAt(last.day, last.minutes, timezone);
      if (new Date(at).getTime() !== new Date(call.startsAt).getTime())
        onDrop(call, at);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const entries: Entry[] = [
    ...meetings.map((call) => ({
      id: call.id,
      startsAt: call.startsAt,
      endsAt: call.endsAt,
      call,
    })),
    ...outside
      .filter((event) => !event.allDay)
      .map((event) => ({
        id: event.id,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        event,
      })),
  ];
  const allDay = outside.filter((event) => event.allDay);

  return (
    <div
      className={cn(PANEL, "flex flex-col overflow-hidden bg-white", className)}
    >
      <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto">
        <div
          ref={head}
          className="sticky top-0 z-40 flex border-b border-black/[0.08] bg-white"
        >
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
                <DaySteps
                  steps={steps.filter((step) => step.dueOn === day)}
                  team={team}
                  today={today}
                />
                <AllDay
                  events={allDay.filter(
                    (event) => event.startsAt <= day && event.endsAt > day,
                  )}
                  timezone={timezone}
                  now={clock}
                />
              </div>
            );
          })}
        </div>

        <div
          ref={grid}
          className={cn(
            "relative flex",
            drag &&
              "cursor-grabbing select-none [&_button]:pointer-events-none",
          )}
          style={{ height: px(DAY_MINUTES) }}
        >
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
            const placed = placeDay(entries, day, timezone);
            const past =
              day < nowDay ? DAY_MINUTES : day === nowDay ? nowMinutes : 0;
            const draftHere =
              draft && dayKey(draft.startsAt, timezone) === day ? draft : null;
            const dragHere = drag?.day === day ? drag : null;
            return (
              <div
                key={day}
                data-day={day}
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

                {placed.map((place) =>
                  place.entry.call ? (
                    <EventBlock
                      key={place.entry.id}
                      call={place.entry.call}
                      place={place}
                      timezone={timezone}
                      now={clock}
                      hour={hour}
                      moving={place.entry.id === movingId}
                      lifted={drag?.call.id === place.entry.id}
                      onMove={onMove}
                      onCancel={onCancel}
                      onGrab={startDrag}
                      takeDrag={() => {
                        const was = justDragged.current;
                        justDragged.current = false;
                        return was;
                      }}
                    />
                  ) : place.entry.event ? (
                    <GoogleBlock
                      key={place.entry.id}
                      event={place.entry.event}
                      place={place}
                      timezone={timezone}
                      now={clock}
                      hour={hour}
                      moving={place.entry.id === movingId}
                      onMove={onMoveEvent}
                    />
                  ) : null,
                )}

                {dragHere ? (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-1 z-20 truncate rounded-md border-2 border-dashed border-blue-600 bg-blue-600/[0.12] px-2 py-0.5 text-[11.5px] leading-tight font-semibold whitespace-nowrap text-blue-900"
                    style={{
                      top: px(dragHere.minutes),
                      height: Math.max(
                        22,
                        px(
                          (new Date(dragHere.call.endsAt).getTime() -
                            new Date(dragHere.call.startsAt).getTime()) /
                            60_000,
                        ),
                      ),
                    }}
                  >
                    {dragHere.call.name || "No name"},{" "}
                    {formatTime(
                      slotAt(day, dragHere.minutes, timezone),
                      timezone,
                    )}
                  </div>
                ) : null}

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

const placeStyle = (place: Placed, hour: number) => {
  const px = scaled(hour);
  const width = 100 / place.columns;
  return {
    top: px(place.top) + 1,
    height: Math.max(20, px(place.end - place.top) - 2),
    left: `calc(${place.column * width}% + 2px)`,
    width: `calc(${width}% - 6px)`,
  };
};

function GoogleBlock({
  event,
  place,
  timezone,
  now,
  hour,
  moving,
  onMove,
}: {
  event: GoogleItem;
  place: Placed;
  timezone: string;
  now: number;
  hour: number;
  moving: boolean;
  onMove: (event: GoogleItem) => void;
}) {
  const tall = scaled(hour)(place.end - place.top) >= 40;
  const body = tall ? (
    <>
      <span className="w-full truncate font-semibold">{event.title}</span>
      <span className="w-full truncate tabular-nums opacity-80">
        {formatRange(event, timezone)}
      </span>
    </>
  ) : (
    <span className="w-full truncate">
      <span className="font-semibold">{event.title}</span>,{" "}
      <span className="tabular-nums">
        {formatTime(event.startsAt, timezone)}
      </span>
    </span>
  );
  const look = cn(
    "absolute z-[6] flex flex-col items-start overflow-hidden rounded-md border px-2 text-left text-[11.5px]! leading-tight transition-colors",
    tall ? "justify-start py-1" : "justify-center py-0",
    event.free
      ? "border-dashed border-black/20 bg-white/80 text-black/55"
      : "border-white bg-black/[0.075] text-black/75",
    moving &&
      "z-10 border-2 border-dashed border-blue-700 bg-white text-blue-900",
  );
  if (!event.link)
    return (
      <div
        title="Busy in Google Calendar"
        className={look}
        style={placeStyle(place, hour)}
      >
        {body}
      </div>
    );
  return (
    <GooglePopover event={event} timezone={timezone} now={now} onMove={onMove}>
      <Button
        type="button"
        variant="bare"
        size="none"
        className={cn(look, "hover:brightness-95", FOCUS_RING)}
        style={placeStyle(place, hour)}
      >
        {body}
      </Button>
    </GooglePopover>
  );
}

function GooglePopover({
  event,
  timezone,
  now,
  onMove,
  children,
}: {
  event: GoogleItem;
  timezone: string;
  now: number;
  onMove?: (event: GoogleItem) => void;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const lastDay = event.allDay ? addDays(event.endsAt, -1) : event.endsAt;
  const over = !event.allDay && new Date(event.endsAt).getTime() <= now;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={12}
        className="w-80 rounded-2xl p-4"
      >
        <div className="flex items-start justify-between gap-3">
          <p className="font-display min-w-0 text-[1.15rem] leading-tight font-semibold tracking-[-0.03em] break-words">
            {event.title}
          </p>
          <Pill tone="muted">{over ? "Ended" : "Google Calendar"}</Pill>
        </div>
        <p className="mt-3 text-[13px] text-black/75 tabular-nums">
          {event.allDay
            ? lastDay > event.startsAt
              ? `${formatDateKey(event.startsAt)} to ${formatDateKey(lastDay)}`
              : formatDateKey(event.startsAt)
            : `${formatShortDay(event.startsAt, timezone)}, ${formatRange(event, timezone)}`}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {event.link ? (
            <Button
              asChild
              variant="admin-cta"
              size="admin-sm"
              className="text-[12.5px]"
            >
              <a href={event.link} target="_blank" rel="noreferrer">
                <ExternalLink className="size-3.5" />
                Open in Google
              </a>
            </Button>
          ) : null}
          {event.meetUrl && !over ? (
            <Button
              asChild
              variant="admin-secondary"
              size="admin-sm"
              className="text-[12.5px]"
            >
              <a href={event.meetUrl} target="_blank" rel="noreferrer">
                <Video className="size-3.5" />
                Join Meet
              </a>
            </Button>
          ) : null}
          {event.canMove && onMove && !over ? (
            <Button
              type="button"
              variant="admin-secondary"
              size="admin-sm"
              onClick={() => {
                setOpen(false);
                onMove(event);
              }}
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

function EventBlock({
  call,
  place,
  timezone,
  now,
  hour,
  moving,
  lifted,
  onMove,
  onCancel,
  onGrab,
  takeDrag,
}: {
  call: Call;
  place: Placed;
  timezone: string;
  now: number;
  hour: number;
  moving: boolean;
  lifted: boolean;
  onMove: (call: Call) => void;
  onCancel: (call: Call) => void;
  onGrab: (call: Call, event: React.PointerEvent) => void;
  takeDrag: () => boolean;
}) {
  const px = scaled(hour);
  const tall = px(place.end - place.top) >= 40;
  const over = new Date(call.endsAt).getTime() <= now;
  const movable = call.status === "booked" && !over;
  const name = call.name || "No name";

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="bare"
          size="none"
          title={movable ? "Drag to move" : undefined}
          onPointerDown={movable ? (event) => onGrab(call, event) : undefined}
          onClick={(event) => {
            if (takeDrag()) event.preventDefault();
          }}
          className={cn(
            "absolute z-10 flex-col items-start overflow-hidden rounded-md border border-white px-2 text-left text-[11.5px]! leading-tight transition-colors",
            tall ? "justify-start py-1" : "justify-center py-0",
            FOCUS_RING,
            EVENT[call.status],
            movable && "cursor-grab",
            call.status === "booked" && over && "opacity-60",
            lifted && "opacity-40",
            moving &&
              "border-2 border-dashed border-blue-700 bg-white text-blue-900 opacity-100 hover:bg-white",
          )}
          style={placeStyle(place, hour)}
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
      <PopoverContent
        align="start"
        collisionPadding={12}
        className="w-80 rounded-2xl p-4"
      >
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
          {call.status === "booked" && !over ? (
            <Button
              type="button"
              variant="admin-danger"
              size="admin-sm"
              onClick={() => onCancel(call)}
              className="text-[12.5px]!"
            >
              <CalendarX2 className="size-3.5" />
              Cancel meeting
            </Button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

const STEP_CHIP =
  "block w-full truncate rounded px-1.5 py-px text-left text-[10.5px]! font-medium!";

function DaySteps({
  steps,
  team,
  today,
}: {
  steps: Step[];
  team: SalesMember[];
  today: string;
}) {
  if (!steps.length) return null;
  const shown = steps.length > 3 ? steps.slice(0, 2) : steps;
  const rows = (items: Step[]) => (
    <PopoverContent
      align="start"
      collisionPadding={12}
      className="w-80 rounded-2xl px-4 py-2"
    >
      <ul className="max-h-80 divide-y divide-black/[0.06] overflow-y-auto">
        {items.map((step) => (
          <li key={step.id}>
            <StepRow step={step} today={today} team={team} showPerson />
          </li>
        ))}
      </ul>
    </PopoverContent>
  );

  return (
    <div className="mt-0.5 flex w-full flex-col gap-0.5 px-1">
      {shown.map((step) => {
        const late = step.dueOn !== null && step.dueOn < today;
        const text = stepLine(step);
        return (
          <Popover key={step.id}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="bare"
                size="none"
                title={text}
                className={cn(
                  STEP_CHIP,
                  FOCUS_RING,
                  late
                    ? "bg-red-600/10 text-red-800 hover:bg-red-600/15"
                    : "bg-gd-green/15 text-gd-green-ink hover:bg-gd-green/25",
                )}
              >
                {text}
              </Button>
            </PopoverTrigger>
            {rows([step])}
          </Popover>
        );
      })}
      {steps.length > shown.length ? (
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="bare"
              size="none"
              className={cn(
                STEP_CHIP,
                FOCUS_RING,
                "text-gd-green-ink hover:bg-gd-green/15",
              )}
            >
              {steps.length - shown.length} more
            </Button>
          </PopoverTrigger>
          {rows(steps)}
        </Popover>
      ) : null}
    </div>
  );
}

function AllDay({
  events,
  timezone,
  now,
}: {
  events: GoogleItem[];
  timezone: string;
  now: number;
}) {
  if (!events.length) return null;
  return (
    <div className="mt-0.5 flex w-full flex-col gap-0.5 px-1">
      {events.slice(0, 2).map((event) => (
        <GooglePopover
          key={event.id}
          event={event}
          timezone={timezone}
          now={now}
        >
          <Button
            type="button"
            variant="bare"
            size="none"
            title={event.title}
            className={cn(
              STEP_CHIP,
              FOCUS_RING,
              "bg-black/[0.075] text-black/70 hover:bg-black/[0.11]",
            )}
          >
            {event.title}
          </Button>
        </GooglePopover>
      ))}
      {events.length > 2 ? (
        <span className="px-1.5 text-[10px] text-black/50">
          {events.length - 2} more
        </span>
      ) : null}
    </div>
  );
}

export function StatusPill({ call, now }: { call: Call; now: number }) {
  if (call.status === "done") return <Pill tone="ok">Done</Pill>;
  if (call.status === "no_show") return <Pill tone="warning">No show</Pill>;
  if (call.status === "cancelled") return <Pill tone="muted">Cancelled</Pill>;
  if (new Date(call.endsAt).getTime() <= now)
    return <Pill tone="danger">Ended</Pill>;
  if (new Date(call.startsAt).getTime() <= now)
    return <Pill tone="ok">Happening now</Pill>;
  return <Pill tone="info">Booked</Pill>;
}
