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
import { FOCUS_RING } from "@/lib/admin-ui";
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
        <Button
          asChild
          variant="admin-secondary"
          size="admin"
          className="text-[13px]"
        >
          <Link href={link({ date: today })} scroll={false}>
            Today
          </Link>
        </Button>
        <div className="flex items-center">
          <Button asChild variant="admin-icon" size="none" className="size-9">
            <Link
              href={link({ date: addDays(day, -jump) })}
              aria-label={view === "day" ? "Day before" : "Week before"}
              scroll={false}
            >
              <ChevronLeft className="size-4.5" />
            </Link>
          </Button>
          <Button asChild variant="admin-icon" size="none" className="size-9">
            <Link
              href={link({ date: addDays(day, jump) })}
              aria-label={view === "day" ? "Next day" : "Next week"}
              scroll={false}
            >
              <ChevronRight className="size-4.5" />
            </Link>
          </Button>
        </div>
        <h1 className="font-display text-[1.5rem] leading-none font-semibold tracking-[-0.04em] text-[#14171a] tabular-nums sm:text-[1.75rem]">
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
            <TabsList className="h-9 rounded-xl border border-black/[0.08] bg-white p-1">
              {(["day", "week"] as const).map((item) => (
                <TabsTrigger
                  key={item}
                  value={item}
                  className="data-[state=active]:bg-gd-panel-dark rounded-lg px-3.5 text-[13px] font-medium text-black/55 hover:text-black data-[state=active]:text-white data-[state=active]:shadow-none data-[state=active]:hover:text-white"
                >
                  {item === "day" ? "Day" : "Week"}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <Button
            type="button"
            variant="admin-cta"
            size="admin"
            data-button-fill
            onClick={bookNext}
          >
            <CalendarPlus className="size-4" />
            <span className="button-fill-fx__label">Book meeting</span>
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
            variant="admin-secondary"
            size="admin-sm"
            onClick={() => setMovingEvent(null)}
            className="text-xs!"
          >
            Keep the old time
          </Button>
        </Banner>
      ) : moving ? (
        <Banner
          icon={CalendarClock}
          text={`Pick a new time for ${moving.name || "this meeting"}`}
        >
          <Button
            asChild
            variant="admin-secondary"
            size="admin-sm"
            className="text-xs"
          >
            <Link href={`/sales/meetings/${moving.id}`}>Keep the old time</Link>
          </Button>
        </Banner>
      ) : person ? (
        <Banner
          icon={CalendarPlus}
          text={`Pick a time for ${person.fullName || "this lead"}`}
        >
          <Button
            asChild
            variant="admin-ghost"
            size="admin-sm"
            className="text-xs"
          >
            <Link href={link({ person: null })} scroll={false}>
              <X className="size-3.5" />
              Not now
            </Link>
          </Button>
        </Banner>
      ) : null}

      <div
        role="tablist"
        aria-label="Day"
        className="mb-2 grid grid-cols-7 gap-1 md:hidden"
      >
        {week.map((item) => (
          <Button
            key={item}
            type="button"
            role="tab"
            aria-selected={item === picked}
            variant="bare"
            size="none"
            onClick={() =>
              view === "day"
                ? router.push(link({ date: item }), { scroll: false })
                : setPicked(item)
            }
            className={cn(
              "h-12 flex-col gap-0.5 rounded-xl",
              FOCUS_RING,
              item === picked
                ? "bg-gd-panel-dark text-white"
                : item === today
                  ? "text-gd-green-deep"
                  : "text-black/60",
            )}
          >
            <span className="text-[11px] font-normal">
              {formatDateKey(item, { weekday: "short" })}
            </span>
            <span className="text-[14px] font-semibold tabular-nums">
              {Number(item.slice(8))}
            </span>
          </Button>
        ))}
      </div>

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
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-700/20 bg-blue-600/[0.06] px-4 py-2.5 text-[13px] text-blue-950">
      <span className="flex items-center gap-2.5">
        <Icon className="size-4 shrink-0 text-blue-700" />
        {text}
      </span>
      {children}
    </div>
  );
}
