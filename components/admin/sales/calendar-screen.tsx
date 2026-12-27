"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  CalendarPlus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";

import { useCanChange, WriteOnly } from "@/components/admin/can-change";
import { moveGoogleEvent, rescheduleCall } from "@/app/(admin)/sales/actions";
import { HoverLink } from "@/components/admin/link-wait";
import { CancelDialog } from "@/components/admin/sales/cancel-dialog";
import { Choice } from "@/components/admin/sales/filter-bar";
import { FormDialog } from "@/components/admin/sales/controls";
import { GoogleBar, GoogleGear } from "@/components/admin/sales/google-panel";
import { useArrowKeys, useGoal } from "@/components/admin/sales/nav";
import { MEETING_TINT, Problem, RING } from "@/components/admin/sales/parts";
import { PanelSkeleton } from "@/components/admin/sales/skeletons";
import { useSave } from "@/components/admin/sales/use-save";
import { WeekView } from "@/components/admin/sales/week-view";
import { parseDate, serialiseDate } from "@/components/common/form-date-picker";
import { showAnswer } from "@/lib/sales/google-answer";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  addDays,
  clockOf,
  dayKey,
  formatDateKey,
  isDateKey,
  type Interval,
} from "@/lib/booking/schedule";
import { CONNECT_MESSAGES, type ConnectMessage } from "@/lib/sales/connect";
import type {
  CalendarWeek,
  Call,
  GoogleItem,
  Person,
  SalesOptions,
} from "@/lib/sales/types";
import { minutesOf, slotAt, weekOf } from "@/lib/sales/week";
import { cn } from "@/lib/utils";

type View = "week" | "day";

const PATH = "/sales/calendar";

const loadBooking = () => import("@/components/admin/sales/book-dialog");

const BookDialog = dynamic(
  () => loadBooking().then((file) => file.BookDialog),
  {
    ssr: false,
    loading: () => (
      <FormDialog open onClose={() => {}} title="Book a meeting" wide>
        <PanelSkeleton rows={4} />
      </FormDialog>
    ),
  },
);

function useOutside(late: Promise<GoogleItem[]> | null) {
  const [found, setFound] = useState<{
    from: Promise<GoogleItem[]>;
    items: GoogleItem[];
  } | null>(null);
  useEffect(() => {
    if (!late) return;
    let live = true;
    late.then((items) => {
      if (live) setFound({ from: late, items });
    });
    return () => {
      live = false;
    };
  }, [late]);
  return {
    outside: late && found ? found.items : NONE,
    reading: late !== null && found?.from !== late,
  };
}

const NONE: GoogleItem[] = [];

function rangeTitle(days: string[]) {
  const first = days[0];
  const last = days[days.length - 1];
  const long = { month: "long", year: "numeric" } as const;
  if (formatDateKey(first, long) === formatDateKey(last, long))
    return formatDateKey(first, long);
  const short = { month: "short", year: "numeric" } as const;
  if (first.slice(0, 4) === last.slice(0, 4))
    return `${formatDateKey(first, { month: "short" })} to ${formatDateKey(last, short)}`;
  return `${formatDateKey(first, short)} to ${formatDateKey(last, short)}`;
}

const after = (startsAt: string, minutes: number) => ({
  startsAt,
  endsAt: new Date(
    new Date(startsAt).getTime() + minutes * 60_000,
  ).toISOString(),
});

const lengthOf = (item: Interval) =>
  (new Date(item.endsAt).getTime() - new Date(item.startsAt).getTime()) /
  60_000;

export function CalendarScreen({
  day: loadedDay,
  view: loadedView,
  first,
  last,
  now,
  options,
  calendar,
  googleResult,
  outside: late,
  person: loadedPerson,
  missed,
  moving: loadedMoving,
  canSetUp,
  who: loadedWho,
  everyone,
}: {
  // Whose meetings to show. Only a Super Admin can pick.
  who: string | null;
  everyone: boolean;
  day: string;
  view: View;
  first: string;
  last: string;
  now: number;
  options: SalesOptions;
  calendar: CalendarWeek;
  googleResult: ConnectMessage | null;
  outside: Promise<GoogleItem[]> | null;
  person: Person | null;
  missed: Call | null;
  moving: Call | null;
  canSetUp: boolean;
}) {
  const { settings, today, team } = options;
  const { timezone } = settings;
  const { goal, go } = useGoal(PATH);
  const canChange = useCanChange();
  const { outside, reading } = useOutside(late);
  const aimed = goal?.get("date");
  const day = goal ? (isDateKey(aimed) ? aimed : today) : loadedDay;
  const view: View = goal
    ? goal.get("view") === "day"
      ? "day"
      : "week"
    : loadedView;
  const who = goal ? goal.get("who") : loadedWho;
  const person =
    !canChange || (goal && !goal.get("person")) ? null : loadedPerson;
  const moving =
    !canChange || (goal && !goal.get("move")) ? null : loadedMoving;
  const week = useMemo(() => weekOf(day), [day]);
  const days = useMemo(
    () => (view === "day" ? [day] : week),
    [view, day, week],
  );
  const meetings = useMemo(
    () => calendar.meetings.filter((call) => call.status !== "cancelled"),
    [calendar.meetings],
  );
  useEffect(() => {
    const timer = window.setTimeout(loadBooking, 1500);
    return () => window.clearTimeout(timer);
  }, []);
  const [picked, setPicked] = useState(day);
  const [seenDay, setSeenDay] = useState(day);
  if (seenDay !== day) {
    setSeenDay(day);
    setPicked(day);
  }
  const [booking, setBooking] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [jumping, setJumping] = useState(false);
  const [cancelling, setCancelling] = useState<Call | null>(null);
  const [movingEvent, setMovingEvent] = useState<GoogleItem | null>(null);
  const [shifting, setShifting] = useState<{
    item: Interval & { id: string };
    to: string;
  } | null>(null);
  const { pending: shiftPending, save: saveShift } = useSave();

  const shift = (call: Call, to: string, then?: (startsAt: string) => void) => {
    if (shiftPending || to === call.startsAt) return;
    setShifting({ item: call, to });
    saveShift(() => rescheduleCall(call.id, to, ""), {
      loud: true,
      done: (answer) => {
        showAnswer("Meeting moved", answer);
        then?.(to);
      },
    });
  };

  const shiftEvent = (event: GoogleItem, to: string) => {
    if (shiftPending || to === event.startsAt) return;
    setShifting({ item: event, to });
    saveShift(() => moveGoogleEvent(event.id, to), {
      notice: "Event moved",
      loud: true,
      done: () => setMovingEvent(null),
    });
  };

  const link = (change: {
    date?: string;
    view?: View;
    person?: string | null;
    move?: string | null;
    whose?: string | null;
  }) => {
    const params = new URLSearchParams();
    const date = change.date ?? day;
    if (date !== today) params.set("date", date);
    const nextView = change.view ?? view;
    if (nextView === "day") params.set("view", "day");
    const lead = change.person === undefined ? person?.id : change.person;
    if (lead) params.set("person", lead);
    const move = change.move === undefined ? moving?.id : change.move;
    if (move) params.set("move", move);
    const whose = change.whose === undefined ? who : change.whose;
    if (whose) params.set("who", whose);
    const text = params.toString();
    return text ? `${PATH}?${text}` : PATH;
  };
  const jump = view === "day" ? 1 : 7;
  const turn = (way: number) => go(link({ date: addDays(day, way * jump) }));
  useArrowKeys(turn);

  const book = (startsAt: string) => {
    if (movingEvent) {
      shiftEvent(movingEvent, startsAt);
      return;
    }
    if (moving) {
      shift(moving, startsAt, (to) =>
        go(link({ move: null, date: dayKey(to, timezone) }), true),
      );
      return;
    }
    setBooking(startsAt);
    setOpen(true);
  };

  const bookNext = () => {
    const at = Date.now();
    const current = dayKey(at, timezone);
    const target = picked > current ? picked : current;
    if (target > current) {
      book(slotAt(target, minutesOf(settings.dayFrom), timezone));
      return;
    }
    const next = Math.ceil((minutesOf(clockOf(at, timezone)) + 1) / 30) * 30;
    book(
      next >= 1440
        ? slotAt(addDays(current, 1), minutesOf(settings.dayFrom), timezone)
        : slotAt(current, next, timezone),
    );
  };

  const draft =
    shiftPending && shifting
      ? after(shifting.to, lengthOf(shifting.item))
      : open && booking
        ? after(booking, settings.callMinutes)
        : null;

  return (
    <div className="mx-auto -mb-8 flex h-[calc(100dvh-5rem-var(--notice))] min-h-[32rem] max-w-[1500px] flex-col sm:-mb-10 md:h-[calc(100dvh-5.25rem-var(--notice))]">
      <div className="mb-4 flex flex-wrap items-center gap-x-1 gap-y-2.5 sm:gap-x-2">
        <h1 className="min-w-0 text-[22px] leading-8 font-semibold tracking-[-0.03em] sm:mr-1">
          <Popover open={jumping} onOpenChange={setJumping}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="bare"
                size="none"
                title="Go to a date"
                className={cn(
                  "group/date gap-1.5 rounded-lg text-left text-[length:inherit]! leading-[inherit] font-semibold! tracking-[inherit] whitespace-normal tabular-nums",
                  RING,
                )}
              >
                {view === "day"
                  ? formatDateKey(day, {
                      weekday: "short",
                      day: "numeric",
                      month: "long",
                    })
                  : rangeTitle(days)}
                <ChevronDown className="text-muted-foreground size-5 transition-transform duration-150 group-data-[state=open]/date:rotate-180" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="start"
              collisionPadding={12}
              className="w-auto rounded-2xl p-1 tracking-normal"
            >
              <Calendar
                mode="single"
                selected={parseDate(day)}
                defaultMonth={parseDate(day)}
                onSelect={(date) => {
                  setJumping(false);
                  if (date) go(link({ date: serialiseDate(date) }));
                }}
              />
            </PopoverContent>
          </Popover>
        </h1>
        <div className="flex items-center">
          <Button
            type="button"
            variant="ghost"
            size="icon-lg"
            aria-label={view === "day" ? "Day before" : "Week before"}
            onClick={() => turn(-1)}
          >
            <ChevronLeft />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-lg"
            aria-label={view === "day" ? "Next day" : "Next week"}
            onClick={() => turn(1)}
          >
            <ChevronRight />
          </Button>
        </div>
        {days.includes(today) ? null : (
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => go(link({ date: today }))}
          >
            Today
          </Button>
        )}
        {reading ? (
          <Spinner
            aria-label="Reading Google Calendar"
            className="text-muted-foreground"
          />
        ) : null}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {canSetUp ? <GoogleGear options={options} /> : null}
          {everyone ? (
            <Choice
              label="Person"
              value={who}
              onChange={(whose) => go(link({ whose }))}
              options={team}
            />
          ) : null}
          <Tabs
            value={view}
            onValueChange={(next) =>
              go(link({ view: next === "day" ? "day" : "week" }))
            }
            className="hidden md:flex"
          >
            <TabsList className="bg-secondary group-data-horizontal/tabs:h-9">
              <TabsTrigger value="day" className="px-3">
                Day
              </TabsTrigger>
              <TabsTrigger value="week" className="px-3">
                Week
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <WriteOnly>
            <Button
              type="button"
              variant="admin-cta"
              size="lg"
              onClick={bookNext}
            >
              <CalendarPlus data-icon="inline-start" />
              <span>
                Book<span className="max-sm:sr-only"> meeting</span>
              </span>
            </Button>
          </WriteOnly>
        </div>
      </div>

      {googleResult && googleResult !== "connected" ? (
        <Problem className="mb-3">{CONNECT_MESSAGES[googleResult]}</Problem>
      ) : null}
      <GoogleBar options={options} canSetUp={canSetUp} />

      {movingEvent ? (
        <Banner
          icon={CalendarClock}
          text={`Pick a new time for ${movingEvent.title}`}
        >
          <Button
            type="button"
            variant="outline"
            className="border-transparent"
            onClick={() => setMovingEvent(null)}
          >
            Keep the old time
          </Button>
        </Banner>
      ) : moving ? (
        <Banner
          icon={CalendarClock}
          text={`Pick a new time for ${moving.name || "this meeting"}`}
        >
          <Button asChild variant="outline" className="border-transparent">
            <HoverLink href={`/sales/meetings/${moving.id}`}>
              Keep the old time
            </HoverLink>
          </Button>
        </Banner>
      ) : person ? (
        <Banner
          icon={missed ? CalendarClock : CalendarPlus}
          text={`Pick a ${missed ? "new time" : "time"} for ${person.fullName || "this lead"}`}
        >
          <Button
            type="button"
            variant="ghost"
            onClick={() => go(link({ person: null }))}
          >
            <X className="size-3.5" />
            Not now
          </Button>
        </Banner>
      ) : null}

      <ToggleGroup
        type="single"
        aria-label="Day"
        value={picked}
        onValueChange={(item) => {
          if (!item) return;
          if (view === "day") go(link({ date: item }));
          else setPicked(item);
        }}
        className="mb-2 grid w-full grid-cols-7 gap-1 md:hidden"
      >
        {week.map((item) => (
          <ToggleGroupItem
            key={item}
            value={item}
            className={cn(
              "data-[state=on]:bg-foreground h-12 min-w-0 flex-col gap-0.5 rounded-xl px-0 data-[state=on]:text-white",
              item === today && "text-gd-green-deep",
            )}
          >
            <span className="text-xs font-normal">
              {formatDateKey(item, { weekday: "short" })}
            </span>
            <span className="tabular-nums">{Number(item.slice(8))}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <WeekView
        className="min-h-0 flex-1"
        days={days}
        selected={view === "day" ? day : picked}
        now={now}
        settings={settings}
        meetings={meetings}
        steps={calendar.steps ?? []}
        team={team}
        campaigns={options.campaigns}
        today={today}
        outside={outside}
        draft={draft}
        movingId={
          shiftPending && shifting
            ? shifting.item.id
            : (movingEvent?.id ?? moving?.id ?? null)
        }
        isReady={(item) => item >= first && item <= last}
        onSlot={book}
        onOpenDay={(item) => go(link({ date: item, view: "day" }))}
        onMove={(call) => go(link({ move: call.id, person: null }))}
        onMoveEvent={setMovingEvent}
        onDrop={(call, to) => shift(call, to)}
        onCancel={setCancelling}
      />

      {cancelling ? (
        <CancelDialog
          key={cancelling.id}
          call={cancelling}
          open
          onClose={() => setCancelling(null)}
          onCancelled={() => setCancelling(null)}
        />
      ) : null}

      {booking ? (
        <BookDialog
          open={open}
          startsAt={booking}
          person={person}
          missed={person ? missed : null}
          settings={settings}
          team={options.team}
          campaigns={options.campaigns}
          onClose={() => setOpen(false)}
          onBooked={(startsAt) => {
            setOpen(false);
            setBooking(null);
            go(link({ person: null, date: dayKey(startsAt, timezone) }), true);
          }}
        />
      ) : null}
    </div>
  );
}

function Banner({
  icon: Icon,
  text,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  text: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="status"
      className={cn(
        "mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl py-2.5 pr-2.5 pl-4 text-sm",
        MEETING_TINT,
      )}
    >
      <span className="flex items-center gap-2 font-medium">
        <Icon className="size-4 shrink-0" />
        {text}
      </span>
      {children}
    </div>
  );
}
