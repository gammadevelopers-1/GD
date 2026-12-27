"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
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
      <span className="bg-brand absolute inline-flex size-full animate-ping rounded-full opacity-75" />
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

export function MeetingLight({
  soon,
  start,
  place,
  about,
}: {
  soon: Soon;
  start: number;
  place: keyof typeof PLACES;
  about: (keyof typeof LIGHTS)[];
}) {
  const now = useNow(start);
  const today = dayKey(now, soon.timezone);
  const over = (item: Soon["meetings"][number]) =>
    new Date(item.endsAt).getTime() <= now;
  const why = about.find((kind) =>
    kind === "today"
      ? soon.meetings.some(
          (item) =>
            !over(item) && dayKey(item.startsAt, soon.timezone) === today,
        )
      : Boolean(soon.action) ||
        soon.meetings.some((item) => item.canFill && over(item)),
  );
  if (!why) return null;
  return (
    <>
      <Light className={PLACES[place]} />
      <span className={cn("sr-only", place === "menu" && "md:hidden")}>
        , {LIGHTS[why]}
      </span>
    </>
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
