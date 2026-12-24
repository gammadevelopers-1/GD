import "server-only";

import type { Viewer } from "@/data/auth";
import { getCalendarWeek, getToday } from "@/data/sales";
import type { Call } from "@/lib/sales/types";
import { canSee } from "@/lib/team/tabs";

export const MEETING_DAYS = 3;

// Booked meetings of the next days, or null for someone without that tab.
export async function getNextMeetings(
  viewer: Viewer,
): Promise<{ meetings: Call[]; now: number } | null> {
  const now = Date.now();
  const until = now + MEETING_DAYS * 24 * 60 * 60 * 1000;
  const week = canSee(viewer, "sales_calendar")
    ? await getCalendarWeek(
        new Date(now).toISOString(),
        new Date(until).toISOString(),
      ).catch(() => null)
    : null;
  const today =
    !week && canSee(viewer, "sales_today")
      ? await getToday(viewer.role !== "owner").catch(() => null)
      : null;
  const booked = week?.meetings ?? today?.meetings;
  if (!booked) return null;
  return {
    now,
    meetings: booked
      .filter(
        (call) =>
          call.status === "booked" &&
          new Date(call.endsAt).getTime() > now &&
          new Date(call.startsAt).getTime() < until,
      )
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
  };
}
