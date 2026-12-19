"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  CalendarClock,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";

import { moveGoogleEvent, rescheduleCall } from "@/app/(admin)/sales/actions";
import { BookDialog } from "@/components/admin/sales/book-dialog";
import { GoogleBar, GoogleGear } from "@/components/admin/sales/google-panel";
import { Problem } from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { CancelDialog } from "@/components/admin/sales/cancel-dialog";
import { WeekView } from "@/components/admin/sales/week-view";
import { showAnswer } from "@/lib/sales/google-answer";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert } from "@/components/ui/alert";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  addDays,
  clockOf,
  dayKey,
  formatDateKey,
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
  day,
  view,
  now,
  options,
  calendar,
  googleResult,
  outside,
  person,
  moving,
  canSetUp,
}: {
  day: string;
  view: View;
  now: number;
  options: SalesOptions;
  calendar: CalendarWeek;
  googleResult: ConnectMessage | null;
  outside: GoogleItem[];
  person: Person | null;
  moving: Call | null;
  canSetUp: boolean;
}) {
  const { settings, today, team } = options;
  const { timezone } = settings;
  const router = useRouter();
  const week = weekOf(day);
  const days = view === "day" ? [day] : week;
  const [picked, setPicked] = useState(day);
  const [seenDay, setSeenDay] = useState(day);
  if (seenDay !== day) {
    setSeenDay(day);
    setPicked(day);
  }
  const [booking, setBooking] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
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
  }) => {
    const params = new URLSearchParams();
    const date = change.date ?? day;
    if (date !== today) params.set("date", date);
    const nextView = change.view ?? view;
    if (nextView === "day") params.set("view", "day");
    const who = change.person === undefined ? person?.id : change.person;
    if (who) params.set("person", who);
    const move = change.move === undefined ? moving?.id : change.move;
    if (move) params.set("move", move);
    const text = params.toString();
    return `/sales/calendar${text ? `?${text}` : ""}`;
  };
  const jump = view === "day" ? 1 : 7;

  const book = (startsAt: string) => {
    if (movingEvent) {
      shiftEvent(movingEvent, startsAt);
      return;
    }
    if (moving) {
      shift(moving, startsAt, (to) =>
        router.replace(link({ move: null, date: dayKey(to, timezone) }), {
          scroll: false,
        }),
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
    <div className="mx-auto -mb-8 flex h-[calc(100dvh-5rem)] min-h-[32rem] max-w-[1500px] flex-col sm:-mb-10 lg:h-[calc(100dvh-5.25rem)]">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2.5">
        <Button asChild variant="outline" size="lg">
          <Link href={link({ date: today })} scroll={false}>
            Today
          </Link>
        </Button>
        <div className="flex items-center">
          <Button asChild variant="ghost" size="icon-lg">
            <Link
              href={link({ date: addDays(day, -jump) })}
              aria-label={view === "day" ? "Day before" : "Week before"}
              scroll={false}
            >
              <ChevronLeft />
            </Link>
          </Button>
          <Button asChild variant="ghost" size="icon-lg">
            <Link
              href={link({ date: addDays(day, jump) })}
              aria-label={view === "day" ? "Next day" : "Next week"}
              scroll={false}
            >
              <ChevronRight />
            </Link>
          </Button>
        </div>
        <h1 className="min-w-0 text-2xl font-semibold tracking-tight break-words tabular-nums">
          {view === "day"
            ? formatDateKey(day, {
                weekday: "long",
                day: "numeric",
                month: "long",
              })
            : rangeTitle(days)}
        </h1>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {canSetUp ? <GoogleGear options={options} /> : null}
          <Tabs
            value={view}
            onValueChange={(next) =>
              router.push(link({ view: next === "day" ? "day" : "week" }), {
                scroll: false,
              })
            }
            className="hidden md:flex"
          >
            <TabsList className="group-data-horizontal/tabs:h-9">
              <TabsTrigger value="day" className="px-3">
                Day
              </TabsTrigger>
              <TabsTrigger value="week" className="px-3">
                Week
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <Button type="button" size="lg" onClick={bookNext}>
            <CalendarPlus data-icon="inline-start" />
            Book meeting
          </Button>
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
          <Button asChild variant="outline">
            <Link href={`/sales/meetings/${moving.id}`}>Keep the old time</Link>
          </Button>
        </Banner>
      ) : person ? (
        <Banner
          icon={CalendarPlus}
          text={`Pick a time for ${person.fullName || "this lead"}`}
        >
          <Button asChild variant="ghost">
            <Link href={link({ person: null })} scroll={false}>
              <X className="size-3.5" />
              Not now
            </Link>
          </Button>
        </Banner>
      ) : null}

      <ToggleGroup
        type="single"
        aria-label="Day"
        value={picked}
        onValueChange={(item) => {
          if (!item) return;
          if (view === "day")
            router.push(link({ date: item }), { scroll: false });
          else setPicked(item);
        }}
        className="mb-2 grid w-full grid-cols-7 gap-1 md:hidden"
      >
        {week.map((item) => (
          <ToggleGroupItem
            key={item}
            value={item}
            className={cn(
              "data-[state=on]:bg-primary data-[state=on]:text-primary-foreground h-12 min-w-0 flex-col gap-0.5 px-0",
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
        meetings={calendar.meetings.filter(
          (call) => call.status !== "cancelled",
        )}
        steps={calendar.steps ?? []}
        team={team}
        today={today}
        outside={outside}
        draft={draft}
        movingId={
          shiftPending && shifting
            ? shifting.item.id
            : (movingEvent?.id ?? moving?.id ?? null)
        }
        onSlot={book}
        onOpenDay={(item) =>
          router.push(link({ date: item, view: "day" }), { scroll: false })
        }
        onMove={(call) =>
          router.push(link({ move: call.id, person: null }), {
            scroll: false,
          })
        }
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

      <BookDialog
        open={open}
        startsAt={booking}
        person={person}
        settings={settings}
        campaigns={options.campaigns}
        onClose={() => setOpen(false)}
        onBooked={(startsAt) => {
          setOpen(false);
          setBooking(null);
          router.replace(
            link({ person: null, date: dayKey(startsAt, timezone) }),
            { scroll: false },
          );
        }}
      />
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
    <Alert
      role="status"
      className="mb-3 flex flex-wrap items-center justify-between gap-3"
    >
      <span className="flex items-center gap-2 font-medium">
        <Icon className="size-4 shrink-0" />
        {text}
      </span>
      {children}
    </Alert>
  );
}
