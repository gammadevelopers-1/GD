"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";

import { dayKey, formatTime } from "@/lib/booking/schedule";
import { untilLabel } from "@/lib/sales/status";
import type { Soon } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const TICK = 20_000;
const CLOSED = "sales-soon-closed";

export function useNow(start: number) {
  const [now, setNow] = useState(start);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, TICK);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return now;
}

export function Light({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("relative flex size-2.5 shrink-0", className)}
    >
      <span className="bg-brand absolute inline-flex size-full animate-ping rounded-full opacity-75 [animation-duration:2s]" />
      <span className="bg-gd-green relative inline-flex size-full rounded-full" />
    </span>
  );
}

const PLACES = {
  tab: "mr-0.5 ml-auto group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:top-1 group-data-[collapsible=icon]:right-1 group-data-[collapsible=icon]:m-0 group-data-[collapsible=icon]:size-2",
  group: "ml-2 size-2",
  menu: "pointer-events-none absolute top-1.5 right-1.5 size-2 md:hidden",
};

const LIGHTS = {
  // A meeting still to come today.
  today: "meeting today",
  // A meeting that waits for its result or next step.
  action: "a meeting needs you",
};

type Kind = keyof typeof LIGHTS;

// Opening its page stops a light until something new comes.
const PAGES: Record<Kind, string> = {
  today: "/sales",
  action: "/sales/meetings",
};

type Seen = Record<Kind, string[]> & { rest: number };

const SEEN = "sales-light-seen";
const CHANGED = "sales-light-changed";

function listen(tell: () => void) {
  window.addEventListener("storage", tell);
  window.addEventListener(CHANGED, tell);
  return () => {
    window.removeEventListener("storage", tell);
    window.removeEventListener(CHANGED, tell);
  };
}

function readSeen(who: string) {
  try {
    return localStorage.getItem(`${SEEN}:${who}`) ?? "";
  } catch {
    return "";
  }
}

function seenFrom(saved: string | null): Seen {
  try {
    const { today, action, rest } = JSON.parse(saved || "{}");
    return {
      today: Array.isArray(today) ? today : [],
      action: Array.isArray(action) ? action : [],
      rest: Number(rest) || 0,
    };
  } catch {
    return { today: [], action: [], rest: 0 };
  }
}

export function MeetingLight({
  soon,
  start,
  place,
  about,
  who,
}: {
  soon: Soon;
  start: number;
  place: keyof typeof PLACES;
  about: Kind[];
  who: string;
}) {
  const path = usePathname();
  const now = useNow(start);
  const saved = useSyncExternalStore(
    listen,
    () => readSeen(who),
    () => null,
  );
  const seen = useMemo(() => seenFrom(saved), [saved]);

  const { keys, rest } = useMemo(() => {
    const today = dayKey(now, soon.timezone);
    const time = (value: string) => new Date(value).getTime();
    const ended = soon.meetings.filter(
      (item) => item.canFill && time(item.endsAt) <= now,
    );
    return {
      keys: {
        // Shortly before the meeting it counts as new again.
        today: soon.meetings
          .filter(
            (item) =>
              time(item.endsAt) > now &&
              dayKey(item.startsAt, soon.timezone) === today,
          )
          .flatMap((item) => {
            const key = `${item.id} ${item.startsAt}`;
            const close =
              time(item.startsAt) - now <= soon.remindMinutes * 60_000;
            return close ? [key, `${key} soon`] : [key];
          }),
        action: ended.map((item) => `${item.id} ${item.startsAt}`),
      },
      // The ones only the server counted.
      rest: Math.max(
        0,
        (soon.action ?? 0) -
          ended.filter((item) => time(item.endsAt) <= start).length,
      ),
    };
  }, [soon, start, now]);

  useEffect(() => {
    if (saved === null) return;
    const add = (kind: Kind) =>
      path === PAGES[kind]
        ? [
            ...seen[kind],
            ...keys[kind].filter((key) => !seen[kind].includes(key)),
          ].slice(-60)
        : seen[kind];
    const next: Seen = {
      today: add("today"),
      action: add("action"),
      rest: path === PAGES.action ? rest : Math.min(seen.rest, rest),
    };
    if (JSON.stringify(next) === JSON.stringify(seen)) return;
    try {
      localStorage.setItem(`${SEEN}:${who}`, JSON.stringify(next));
      window.dispatchEvent(new Event(CHANGED));
    } catch {}
  }, [saved, seen, keys, rest, path, who]);

  const why =
    saved === null
      ? undefined
      : about.find(
          (kind) =>
            path !== PAGES[kind] &&
            (keys[kind].some((key) => !seen[kind].includes(key)) ||
              (kind === "action" && rest > seen.rest)),
        );
  if (why)
    return (
      <>
        <Light className={PLACES[place]} />
        <span className={cn("sr-only", place === "menu" && "md:hidden")}>
          , {LIGHTS[why]}
        </span>
      </>
    );

  const waiting = keys.action.length + rest;
  if (place !== "tab" || !about.includes("action") || !waiting) return null;
  return (
    <span className="text-muted-foreground mr-0.5 ml-auto text-xs font-medium tabular-nums group-data-[collapsible=icon]:hidden">
      {waiting > 99 ? "99+" : waiting}
      <span className="sr-only"> need action</span>
    </span>
  );
}

function closedOnes(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(CLOSED) ?? "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function close(key: string) {
  try {
    const rest = closedOnes().filter((item) => item !== key);
    localStorage.setItem(CLOSED, JSON.stringify([key, ...rest].slice(0, 30)));
  } catch {}
}

// The pop up before a meeting. After it closes, the light and the bell are still there.
export function MeetingSoon({ soon, start }: { soon: Soon; start: number }) {
  const router = useRouter();
  const now = useNow(start);
  const { meetings, timezone, remindMinutes } = soon;

  useEffect(() => {
    const closed = closedOnes();
    for (const item of meetings) {
      const key = `${item.id} ${item.startsAt}`;
      const left = new Date(item.startsAt).getTime() - now;
      if (!item.mine || left > remindMinutes * 60_000 || closed.includes(key))
        continue;
      if (left <= 0) {
        toast.dismiss(item.id);
        continue;
      }
      toast.info(
        `Meeting with ${item.name || "a lead"} at ${formatTime(item.startsAt, timezone)}`,
        {
          id: item.id,
          description: untilLabel(item.startsAt, now, timezone),
          duration: 30_000,
          closeButton: true,
          onDismiss: () => close(key),
          onAutoClose: () => close(key),
          action: {
            label: "Open",
            onClick: () => {
              close(key);
              router.push(`/sales/meetings/${item.id}`);
            },
          },
        },
      );
    }
  }, [meetings, timezone, remindMinutes, now, router]);

  return null;
}
