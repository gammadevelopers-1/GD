"use client";

import { useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  List,
  MailWarning,
  Search,
} from "lucide-react";

import { EmptyState } from "@/components/admin/empty-state";
import { MeetingSheet } from "@/components/super-admin/meeting-sheet";
import {
  MeetingStatusPill,
  Pill,
  TabBar,
} from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { PANEL, ROW_HOVER } from "@/lib/admin-ui";
import {
  addDays,
  dayKey,
  formatRange,
  formatShortDay,
  formatTime,
  mondayOf,
  relativeDay,
  zoneCity,
  zoneLabel,
} from "@/lib/booking/schedule";
import { phaseOf, type Meeting } from "@/lib/booking/types";
import { cn } from "@/lib/utils";

const TABS = ["upcoming", "past", "cancelled", "all"] as const;
type Tab = (typeof TABS)[number];

const TAB_TEXT: Record<Tab, { label: string; empty: string; hint: string }> = {
  upcoming: {
    label: "Upcoming",
    empty: "No upcoming meetings",
    hint: "New bookings show up here.",
  },
  past: {
    label: "Past",
    empty: "No past meetings yet",
    hint: "Meetings move here once they are over.",
  },
  cancelled: {
    label: "Cancelled",
    empty: "Nothing cancelled",
    hint: "Cancelled meetings stay here with the reason.",
  },
  all: {
    label: "All",
    empty: "No meetings yet",
    hint: "Share the booking page to get the first one.",
  },
};

const tabOf = (meeting: Meeting, now: number): Exclude<Tab, "all"> => {
  const phase = phaseOf(meeting, now);
  return phase === "live" ? "upcoming" : phase;
};

export function MeetingsBoard({
  meetings,
  hostName,
  meetingUrl,
  timezone,
  now,
  openId,
}: {
  meetings: Meeting[];
  hostName: string;
  meetingUrl: string | null;
  timezone: string;
  now: number;
  openId: string | null;
}) {
  const [tab, setTab] = useState<Tab>("upcoming");
  const [view, setView] = useState<"list" | "week">("list");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(openId);

  const found = useMemo(() => {
    const words = query.trim().toLowerCase();
    if (!words) return meetings;
    return meetings.filter((meeting) =>
      [meeting.name, meeting.email, ...meeting.answers.map((a) => a.value)]
        .join(" ")
        .toLowerCase()
        .includes(words),
    );
  }, [meetings, query]);

  const shown = useMemo(() => {
    const list =
      tab === "all"
        ? found
        : found.filter((meeting) => tabOf(meeting, now) === tab);
    const direction = tab === "upcoming" ? 1 : -1;
    return [...list].sort(
      (a, b) => direction * a.startsAt.localeCompare(b.startsAt),
    );
  }, [found, tab, now]);

  function show(id: string | null) {
    setOpen(id);
    window.history.replaceState(
      null,
      "",
      id ? `/super-admin/meetings?open=${id}` : "/super-admin/meetings",
    );
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-black/40" />
          <Input
            type="search"
            variant="admin"
            aria-label="Search meetings"
            placeholder="Search name, email or answer"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-10 pl-9 md:h-8"
          />
        </div>
        <span className="text-[12px] text-black/55">
          {zoneLabel(new Date(now), timezone)}
        </span>
        <div className="ml-auto flex rounded-xl border border-black/[0.08] bg-white p-1">
          {(
            [
              { value: "list", label: "List", icon: List },
              { value: "week", label: "Week", icon: CalendarDays },
            ] as const
          ).map((item) => (
            <Button
              key={item.value}
              type="button"
              variant="admin-ghost"
              size="admin-sm"
              aria-pressed={view === item.value}
              onClick={() => setView(item.value)}
              className="aria-pressed:bg-black/[0.07] aria-pressed:text-black"
            >
              <item.icon />
              {item.label}
            </Button>
          ))}
        </div>
      </div>

      {view === "week" ? (
        <WeekView
          meetings={found}
          timezone={timezone}
          now={now}
          onOpen={show}
        />
      ) : (
        <Tabs
          value={tab}
          onValueChange={(next) => setTab(next as Tab)}
          className="flex-col gap-4"
        >
          <TabBar
            label="Meetings"
            tabs={TABS.map((value) => ({
              value,
              label: TAB_TEXT[value].label,
              count:
                value === "all"
                  ? found.length
                  : found.filter((meeting) => tabOf(meeting, now) === value)
                      .length,
            }))}
          />
          {shown.length ? (
            <MeetingRows
              meetings={shown}
              timezone={timezone}
              now={now}
              onOpen={show}
            />
          ) : (
            <EmptyState
              icon={CalendarDays}
              title={query ? "No match" : TAB_TEXT[tab].empty}
              description={
                query ? "Try another name, email or word." : TAB_TEXT[tab].hint
              }
            />
          )}
        </Tabs>
      )}

      <MeetingSheet
        id={open}
        hostName={hostName}
        meetingUrl={meetingUrl}
        timezone={timezone}
        now={now}
        onClose={() => show(null)}
      />
    </>
  );
}

export function MeetingRows({
  meetings,
  timezone,
  now,
  onOpen,
}: {
  meetings: Meeting[];
  timezone: string;
  now: number;
  onOpen: (id: string) => void;
}) {
  return (
    <ul className={cn(PANEL, "divide-y divide-black/[0.06] overflow-hidden")}>
      {meetings.map((meeting) => (
        <li key={meeting.id}>
          <Button
            type="button"
            variant="bare"
            size="none"
            onClick={() => onOpen(meeting.id)}
            className={cn(
              ROW_HOVER,
              "focus-visible:ring-gd-green/40 grid w-full grid-cols-[minmax(0,1fr)_auto] items-center justify-normal gap-x-4 gap-y-1.5 rounded-none px-4 py-3.5 text-left whitespace-normal focus-visible:ring-2 focus-visible:ring-inset sm:grid-cols-[168px_minmax(0,1fr)_minmax(0,150px)_auto] sm:px-5",
            )}
          >
            <span className="min-w-0 max-sm:col-span-2">
              <span className="block text-[13px] font-semibold tabular-nums first-letter:uppercase">
                {relativeDay(meeting.startsAt, timezone, new Date(now)) ??
                  formatShortDay(meeting.startsAt, timezone)}
              </span>
              <span className="mt-0.5 block text-[12.5px] font-normal text-black/60 tabular-nums">
                {formatRange(meeting, timezone)}
              </span>
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[13.5px] font-semibold">
                {meeting.name}
              </span>
              <span className="mt-0.5 block truncate text-[12.5px] font-normal text-black/60">
                {meeting.email}
              </span>
            </span>
            <span className="min-w-0 text-[12.5px] font-normal text-black/60 tabular-nums max-sm:hidden">
              <span className="block truncate">
                {formatTime(meeting.startsAt, meeting.timezone)}
              </span>
              <span className="block truncate">
                {zoneCity(meeting.timezone)}
              </span>
            </span>
            <span className="flex flex-wrap items-center justify-end gap-1.5">
              {meeting.mailIssue ? (
                <Pill tone="warning">
                  <MailWarning className="size-3" />
                  Email issue
                </Pill>
              ) : null}
              <MeetingStatusPill meeting={meeting} now={now} />
            </span>
          </Button>
        </li>
      ))}
    </ul>
  );
}

function WeekView({
  meetings,
  timezone,
  now,
  onOpen,
}: {
  meetings: Meeting[];
  timezone: string;
  now: number;
  onOpen: (id: string) => void;
}) {
  const today = dayKey(now, timezone);
  const thisWeek = mondayOf(today);
  const [monday, setMonday] = useState(thisWeek);
  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const noon = (day: string) => new Date(`${day}T12:00:00Z`);

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <Button
          type="button"
          variant="admin-secondary"
          size="admin"
          aria-label="Week before"
          onClick={() => setMonday(addDays(monday, -7))}
          className="w-9 px-0"
        >
          <ChevronLeft />
        </Button>
        <Button
          type="button"
          variant="admin-secondary"
          size="admin"
          aria-label="Week after"
          onClick={() => setMonday(addDays(monday, 7))}
          className="w-9 px-0"
        >
          <ChevronRight />
        </Button>
        {monday === thisWeek ? null : (
          <Button
            type="button"
            variant="admin-secondary"
            size="admin"
            onClick={() => setMonday(thisWeek)}
          >
            This week
          </Button>
        )}
        <p className="ml-1 text-[14px] font-semibold tabular-nums">
          {formatShortDay(noon(days[0]), "UTC")} to{" "}
          {formatShortDay(noon(days[6]), "UTC")}
        </p>
      </div>

      <div className="grid gap-px overflow-hidden rounded-[20px] border border-black/[0.07] bg-black/[0.07] lg:grid-cols-7">
        {days.map((day) => {
          const list = meetings
            .filter((meeting) => dayKey(meeting.startsAt, timezone) === day)
            .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
          return (
            <section
              key={day}
              className={cn(
                "bg-gd-panel min-w-0 p-2.5 lg:min-h-[380px]",
                day === today && "bg-white",
              )}
            >
              <h2
                className={cn(
                  "mb-2.5 px-1 text-[12px] font-medium text-black/60 tabular-nums",
                  day === today && "text-gd-green-ink font-semibold",
                )}
              >
                {formatShortDay(noon(day), "UTC")}
              </h2>
              <div className="space-y-1.5">
                {list.map((meeting) => {
                  const phase = phaseOf(meeting, now);
                  return (
                    <Button
                      key={meeting.id}
                      type="button"
                      variant="bare"
                      size="none"
                      onClick={() => onOpen(meeting.id)}
                      className={cn(
                        "focus-visible:ring-gd-green/40 block w-full rounded-[10px] border-l-[3px] px-2.5 py-2 text-left whitespace-normal focus-visible:ring-2",
                        phase === "cancelled"
                          ? "border-l-red-700/50 bg-red-600/[0.06] text-black/55 line-through"
                          : phase === "past"
                            ? "border-l-black/25 bg-black/[0.045] text-black/65"
                            : "border-l-gd-green bg-gd-green/12 hover:bg-gd-green/20",
                      )}
                    >
                      <span className="block text-[12px] font-semibold tabular-nums">
                        {formatTime(meeting.startsAt, timezone)}
                      </span>
                      <span className="mt-0.5 block truncate text-[12.5px] font-medium">
                        {meeting.name}
                      </span>
                    </Button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
