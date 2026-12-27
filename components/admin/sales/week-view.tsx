"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CalendarClock,
  CalendarX2,
  ExternalLink,
  Link2,
  Video,
} from "lucide-react";

import { useCanChange } from "@/components/admin/can-change";
import {
  changeLinkedLead,
  linkEvent,
  markNoShow,
} from "@/app/(admin)/sales/actions";
import { HoverLink } from "@/components/admin/link-wait";
import { ask } from "@/components/admin/sales/ask";
import { ResultFacts } from "@/components/admin/sales/result-facts";
import { sayLinked } from "@/components/admin/sales/link-event";
import { PeopleSearch } from "@/components/admin/sales/person-picker";
import { DayWait } from "@/components/admin/sales/skeletons";
import { StepRow } from "@/components/admin/sales/steps";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Problem,
  RING,
  StatusPill,
  ToneBadge,
} from "@/components/admin/sales/parts";
import { useSave, type SaveProblem } from "@/components/admin/sales/use-save";
import { Spinner } from "@/components/ui/spinner";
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
  Campaign,
  GoogleItem,
  Person,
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
const HOURS = Array.from({ length: 23 }, (_, index) => index + 1);
const scaled = (hour: number) => (minutes: number) => (minutes / 60) * hour;

type Entry = Interval & { id: string; call?: Call; event?: GoogleItem };

const EVENT = {
  booked: "bg-blue-100 text-blue-950 hover:bg-blue-200/80",
  done: "bg-good-soft text-gd-green-ink hover:bg-good-soft-hover",
  no_show: "bg-bad-soft text-red-800 hover:bg-red-100",
  cancelled: "bg-secondary text-muted-foreground line-through",
} as const;

const GHOST =
  "pointer-events-none absolute inset-x-1 z-20 truncate rounded-lg border-2 border-blue-600 bg-blue-50/90 px-2 py-0.5 text-xs leading-tight font-semibold whitespace-nowrap text-blue-900";

const lengthOf = (item: Interval) =>
  (new Date(item.endsAt).getTime() - new Date(item.startsAt).getTime()) /
  60_000;

export function WeekView({
  className,
  days,
  selected,
  now,
  settings,
  meetings,
  steps,
  team,
  campaigns,
  today,
  outside,
  draft,
  movingId,
  isReady,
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
  campaigns: Campaign[];
  today: string;
  outside: GoogleItem[];
  draft: Interval | null;
  movingId: string | null;
  isReady: (day: string) => boolean;
  onSlot: (startsAt: string) => void;
  onOpenDay: (day: string) => void;
  onMove: (call: Call) => void;
  onMoveEvent: (event: GoogleItem) => void;
  onDrop: (call: Call, startsAt: string) => void;
  onCancel: (call: Call) => void;
}) {
  const { timezone } = settings;
  const canChange = useCanChange();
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
  }, [from, hour]);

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
    const length = lengthOf(call);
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
      const found = spot(next.clientX, next.clientY);
      if (!found || (found.day === last?.day && found.minutes === last.minutes))
        return;
      last = found;
      setDrag({ call, ...found });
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

  const placed = useMemo(() => {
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
    return new Map(days.map((day) => [day, placeDay(entries, day, timezone)]));
  }, [meetings, outside, days, timezone]);
  const allDay = outside.filter((event) => event.allDay);

  return (
    <div
      ref={scroller}
      className={cn(
        "relative overflow-y-auto rounded-2xl border bg-white",
        className,
      )}
    >
      <div ref={head} className="sticky top-0 z-40 flex border-b bg-white">
        <div className="text-muted-foreground flex w-14 shrink-0 items-end justify-end pr-2 pb-2 text-[11px] tabular-nums">
          {zoneOffset(new Date(clock), timezone)}
        </div>
        {days.map((day) => {
          const isToday = day === nowDay;
          return (
            <div
              key={day}
              className={cn(
                "min-w-0 flex-1 flex-col items-center gap-0.5 border-l pt-2 pb-2",
                hidden(day) || "flex",
              )}
            >
              <span
                className={cn(
                  "text-[13px] leading-5",
                  isToday ? "font-medium" : "text-muted-foreground",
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
                  "grid size-9 place-items-center rounded-full text-lg! font-semibold! tracking-[-0.02em] tabular-nums transition-colors duration-150",
                  RING,
                  isToday
                    ? "bg-foreground text-white"
                    : "hover:bg-secondary text-foreground",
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
          drag && "cursor-grabbing select-none [&_button]:pointer-events-none",
        )}
        style={{ height: px(DAY_MINUTES) }}
      >
        <div className="relative w-14 shrink-0" aria-hidden>
          {HOURS.map((item) => (
            <span
              key={item}
              className="text-muted-foreground absolute right-2 -translate-y-1/2 text-[11px] whitespace-nowrap tabular-nums"
              style={{ top: px(item * 60) }}
            >
              {hourLabel(item)}
            </span>
          ))}
        </div>

        {days.map((day, index) => {
          const workday = settings.workDays.includes(weekdayOf(day));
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
                "relative min-w-0 flex-1 border-l",
                hidden(day) || "block",
                !workday && "bg-muted",
              )}
            >
              {workday
                ? offHours.map(([start, end]) => (
                    <div
                      key={start}
                      aria-hidden
                      className="bg-muted absolute inset-x-0"
                      style={{ top: px(start), height: px(end - start) }}
                    />
                  ))
                : null}
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0"
                style={{
                  background: `repeating-linear-gradient(to bottom, transparent 0, transparent ${hour - 1}px, var(--color-border) ${hour - 1}px, var(--color-border) ${hour}px)`,
                }}
              />
              {past < DAY_MINUTES && canChange ? (
                <Slots
                  day={day}
                  past={past}
                  hour={hour}
                  timezone={timezone}
                  onSlot={onSlot}
                />
              ) : null}

              {isReady(day) ? null : (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0"
                  style={{
                    top: px(from),
                    height: px(Math.min(span, DAY_MINUTES - from)),
                  }}
                >
                  <DayWait day={index} />
                </div>
              )}

              {(placed.get(day) ?? []).map((place) =>
                place.entry.call ? (
                  <EventBlock
                    key={place.entry.id}
                    call={place.entry.call}
                    campaigns={campaigns}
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
                    campaigns={campaigns}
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
                  className={cn(GHOST, "border-dashed")}
                  style={{
                    top: px(dragHere.minutes),
                    height: Math.max(22, px(lengthOf(dragHere.call))),
                  }}
                >
                  {dragHere.call.title || dragHere.call.name || "No name"},{" "}
                  {formatTime(
                    slotAt(day, dragHere.minutes, timezone),
                    timezone,
                  )}
                </div>
              ) : null}

              {draftHere ? (
                <div
                  aria-hidden
                  className={GHOST}
                  style={{
                    top: px(minutesOf(clockOf(draftHere.startsAt, timezone))),
                    height: Math.max(22, px(lengthOf(draftHere))),
                  }}
                >
                  {formatTime(draftHere.startsAt, timezone)}
                </div>
              ) : null}

              {day === nowDay ? (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 z-30 flex items-center"
                  style={{ top: px(nowMinutes) - 5 }}
                >
                  <span className="-ml-1.5 size-2.5 rounded-full bg-red-600" />
                  <span className="h-px flex-1 bg-red-600" />
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Slots({
  day,
  past,
  hour,
  timezone,
  onSlot,
}: {
  day: string;
  past: number;
  hour: number;
  timezone: string;
  onSlot: (startsAt: string) => void;
}) {
  const [near, setNear] = useState<number | null>(null);
  const px = scaled(hour);
  const find = (event: React.MouseEvent) => {
    const { top } = event.currentTarget.getBoundingClientRect();
    const minutes = ((event.clientY - top) / hour) * 60;
    const start = Math.floor(minutes / STEP) * STEP;
    return start >= 0 && start < DAY_MINUTES && start + STEP > past
      ? start
      : null;
  };
  return (
    <Button
      type="button"
      variant="bare"
      size="none"
      tabIndex={-1}
      aria-label={`Book on ${formatDateKey(day)}`}
      onMouseMove={(event) => setNear(find(event))}
      onMouseLeave={() => setNear(null)}
      onClick={(event) => {
        const start = find(event);
        if (start === null) return;
        onSlot(
          slotAt(
            day,
            start < past ? Math.ceil(past / 15) * 15 : start,
            timezone,
          ),
        );
      }}
      className={cn(
        "absolute inset-0 block h-full w-full rounded-none",
        near === null && "cursor-default",
      )}
    >
      {near === null ? null : (
        <span
          className="absolute inset-x-1 flex items-center rounded-lg bg-blue-600/[0.07] px-2 text-xs font-medium text-blue-900"
          style={{ top: px(near) + 1, height: px(STEP) - 2 }}
        >
          {formatTime(slotAt(day, near, timezone), timezone)}
        </span>
      )}
    </Button>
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
  campaigns,
  place,
  timezone,
  now,
  hour,
  moving,
  onMove,
}: {
  event: GoogleItem;
  campaigns: Campaign[];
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
    "absolute z-[6] flex flex-col items-start overflow-hidden rounded-lg border px-2 text-left text-xs! leading-tight transition-colors duration-150",
    tall ? "justify-start py-1" : "justify-center py-0",
    event.free
      ? "border-border text-muted-foreground border-dashed bg-white"
      : "bg-secondary text-foreground/80 border-white",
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
    <GooglePopover
      event={event}
      campaigns={campaigns}
      timezone={timezone}
      now={now}
      onMove={onMove}
    >
      <Button
        type="button"
        variant="bare"
        size="none"
        className={cn(look, "hover:brightness-95", RING)}
        style={placeStyle(place, hour)}
      >
        {body}
      </Button>
    </GooglePopover>
  );
}

function LeadPane({
  title,
  campaigns,
  pending,
  problem,
  onBack,
  onPick,
}: {
  title: string;
  campaigns?: Campaign[];
  pending: boolean;
  problem: SaveProblem | null;
  onBack: () => void;
  onPick: (person: Person) => void;
}) {
  return (
    <>
      <div className="flex items-center gap-1 px-1 pt-1 pb-0.5">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Back"
          onClick={onBack}
        >
          <ArrowLeft />
        </Button>
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</p>
        {pending ? <Spinner className="mr-2" /> : null}
      </div>
      {problem ? (
        <Problem className="mx-1 my-1 w-auto">{problem.message}</Problem>
      ) : null}
      <PeopleSearch campaigns={campaigns} disabled={pending} onPick={onPick} />
    </>
  );
}

function GooglePopover({
  event,
  campaigns,
  timezone,
  now,
  onMove,
  children,
}: {
  event: GoogleItem;
  campaigns?: Campaign[];
  timezone: string;
  now: number;
  onMove?: (event: GoogleItem) => void;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [linking, setLinking] = useState(false);
  const { pending, problem, setProblem, save } = useSave();
  const lastDay = event.allDay ? addDays(event.endsAt, -1) : event.endsAt;
  const over = !event.allDay && new Date(event.endsAt).getTime() <= now;
  const canChange = useCanChange();
  const canLink =
    canChange && !event.allDay && !event.hidden && Boolean(event.link);
  const toggle = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setLinking(false);
      setProblem(null);
    }
  };

  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={12}
        className={cn("w-80 rounded-2xl p-4", linking && "p-1")}
      >
        {linking ? (
          <LeadPane
            title="Link to a lead"
            campaigns={campaigns}
            pending={pending}
            problem={problem}
            onBack={() => {
              setLinking(false);
              setProblem(null);
            }}
            onPick={(person) =>
              save(() => linkEvent(person.id, event.id), {
                done: (data) => {
                  toggle(false);
                  sayLinked(data.id);
                },
              })
            }
          />
        ) : (
          <GoogleDetails
            event={event}
            timezone={timezone}
            over={over}
            lastDay={lastDay}
          >
            {canLink ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => setLinking(true)}
              >
                <Link2 data-icon="inline-start" />
                Link to a lead
              </Button>
            ) : null}
            {canChange && event.canMove && onMove && !over ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  toggle(false);
                  onMove(event);
                }}
              >
                <CalendarClock data-icon="inline-start" />
                Reschedule
              </Button>
            ) : null}
          </GoogleDetails>
        )}
      </PopoverContent>
    </Popover>
  );
}

function GoogleDetails({
  event,
  timezone,
  over,
  lastDay,
  children,
}: {
  event: GoogleItem;
  timezone: string;
  over: boolean;
  lastDay: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-[17px] leading-6 font-semibold tracking-[-0.015em] break-words">
          {event.title}
        </p>
        <ToneBadge tone="muted">{over ? "Ended" : "Google Calendar"}</ToneBadge>
      </div>
      <p className="mt-2 text-[13px] tabular-nums">
        {event.allDay
          ? lastDay > event.startsAt
            ? `${formatDateKey(event.startsAt)} to ${formatDateKey(lastDay)}`
            : formatDateKey(event.startsAt)
          : `${formatShortDay(event.startsAt, timezone)}, ${formatRange(event, timezone)}`}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {event.link ? (
          <Button asChild>
            <a href={event.link} target="_blank" rel="noreferrer">
              <ExternalLink data-icon="inline-start" />
              Open in Google
            </a>
          </Button>
        ) : null}
        {event.meetUrl && !over ? (
          <Button asChild variant="outline">
            <a href={event.meetUrl} target="_blank" rel="noreferrer">
              <Video data-icon="inline-start" />
              Join Meet
            </a>
          </Button>
        ) : null}
        {children}
      </div>
    </>
  );
}

function EventBlock({
  call,
  campaigns,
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
  campaigns: Campaign[];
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
  const canChange = useCanChange();
  const movable = canChange && call.status === "booked" && !over;
  const name = call.name || "No name";
  const title = call.title || name;
  const [open, setOpen] = useState(false);
  const [changing, setChanging] = useState(false);
  const { pending, problem, setProblem, save } = useSave();
  const toggle = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setChanging(false);
      setProblem(null);
    }
  };
  const missed = () =>
    save(() => markNoShow(call.id), {
      notice: "Marked as no show",
      loud: true,
    });
  const result = () => {
    toggle(false);
    ask({ kind: "result", id: call.id });
  };

  return (
    <Popover open={open} onOpenChange={toggle}>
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
            "absolute z-10 flex-col items-start overflow-hidden rounded-lg border border-white px-2 text-left text-xs! leading-tight transition-colors duration-150",
            tall ? "justify-start py-1" : "justify-center py-0",
            RING,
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
              <span className="w-full truncate font-semibold">{title}</span>
              <span className="w-full truncate tabular-nums opacity-85">
                {formatRange(call, timezone)}
              </span>
            </>
          ) : (
            <span className="w-full truncate">
              <span className="font-semibold">{title}</span>,{" "}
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
        className={cn("w-80 rounded-2xl p-4", changing && "p-1")}
      >
        {changing ? (
          <LeadPane
            title="Change lead"
            campaigns={campaigns}
            pending={pending}
            problem={problem}
            onBack={() => {
              setChanging(false);
              setProblem(null);
            }}
            onPick={(person) =>
              save(() => changeLinkedLead(call.id, person.id), {
                notice: `Linked to ${person.fullName || "the lead"}`,
                done: () => toggle(false),
              })
            }
          />
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[17px] leading-6 font-semibold tracking-[-0.015em] break-words">
                  {title}
                </p>
                {(call.title ? [name, call.company] : [call.company]).some(
                  Boolean,
                ) ? (
                  <p className="text-muted-foreground text-[13px]">
                    {(call.title ? [name, call.company] : [call.company])
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                ) : null}
              </div>
              <StatusPill call={call} now={now} />
            </div>
            <p className="mt-2 text-[13px] tabular-nums">
              {formatShortDay(call.startsAt, timezone)},{" "}
              {formatRange(call, timezone)}
            </p>
            {call.bookedBy ? (
              <p className="text-muted-foreground mt-0.5 text-[13px]">
                Booked by {call.bookedBy}
              </p>
            ) : null}
            {call.resultAt ? (
              <div className="mt-3 border-t pt-3">
                <ResultFacts call={call} short />
              </div>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2">
              <Button asChild>
                <HoverLink href={`/sales/meetings/${call.id}`}>
                  Open meeting
                </HoverLink>
              </Button>
              {call.status === "booked" && call.meetUrl && !over ? (
                <Button asChild variant="outline">
                  <a href={call.meetUrl} target="_blank" rel="noreferrer">
                    <Video data-icon="inline-start" />
                    Join Meet
                  </a>
                </Button>
              ) : null}
              {movable ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onMove(call)}
                >
                  <CalendarClock data-icon="inline-start" />
                  Reschedule
                </Button>
              ) : null}
              {movable ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onCancel(call)}
                >
                  <CalendarX2 data-icon="inline-start" />
                  Cancel meeting
                </Button>
              ) : null}
              {canChange && call.status === "booked" && over ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={missed}
                  >
                    {pending ? <Spinner data-icon="inline-start" /> : null}
                    Didn&apos;t happen
                  </Button>
                  {call.canFill ? (
                    <Button type="button" variant="outline" onClick={result}>
                      Add the result
                    </Button>
                  ) : null}
                </>
              ) : null}
              {canChange &&
              call.status === "no_show" &&
              call.flag === "no_show" ? (
                <Button asChild variant="outline">
                  <HoverLink href={`/sales/calendar?person=${call.personId}`}>
                    <CalendarClock data-icon="inline-start" />
                    Reschedule
                  </HoverLink>
                </Button>
              ) : null}
              {canChange && call.linked ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setChanging(true)}
                >
                  <Link2 data-icon="inline-start" />
                  Change lead
                </Button>
              ) : null}
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

const STEP_CHIP =
  "block w-full truncate rounded-md px-1.5 py-0.5 text-left text-[11px]! leading-4 font-medium!";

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
      className="w-80 px-4 py-2"
    >
      <ul className="max-h-80 divide-y overflow-y-auto">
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
                  RING,
                  late
                    ? "bg-bad-soft text-red-800 hover:bg-red-100"
                    : "text-gd-green-ink bg-good-soft hover:bg-good-soft-hover",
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
                RING,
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
              RING,
              "bg-secondary text-foreground/80 hover:bg-border",
            )}
          >
            {event.title}
          </Button>
        </GooglePopover>
      ))}
      {events.length > 2 ? (
        <span className="text-muted-foreground px-1.5 text-[11px]">
          {events.length - 2} more
        </span>
      ) : null}
    </div>
  );
}
