import "server-only";

import type { Viewer } from "@/data/auth";
import { getClientMeetings } from "@/data/client-meetings";
import { getCalendarWeek, getToday } from "@/data/sales";
import { canSee } from "@/lib/team/tabs";

export const MEETING_DAYS = 3;
// There are fewer of these, so they show earlier.
const CLIENT_MEETING_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

export type NextMeeting = {
  id: string;
  href: string;
  title: string;
  about: string;
  startsAt: string;
  // Only for a meeting with a client.
  link: string | null;
};

// Sales meetings and client meetings of the next days in one list, or null when there is nothing to show here.
export async function getNextMeetings(viewer: Viewer): Promise<{
  meetings: NextMeeting[];
  now: number;
  calendar: boolean;
} | null> {
  const now = Date.now();
  const until = now + MEETING_DAYS * DAY;
  const clientsUntil = now + CLIENT_MEETING_DAYS * DAY;
  const calendar = canSee(viewer, "sales_calendar");
  const [booked, clients] = await Promise.all([
    getSalesMeetings(viewer, now, until),
    getClientMeetings(null, new Date(clientsUntil).toISOString()).catch(
      () => [],
    ),
  ]);
  if (!booked && !clients.length) return null;

  const sales = (booked ?? [])
    .filter(
      (call) =>
        call.status === "booked" &&
        new Date(call.endsAt).getTime() > now &&
        new Date(call.startsAt).getTime() < until,
    )
    .map((call) => ({
      id: call.id,
      href: `/sales/meetings/${call.id}`,
      title: call.name || "No name",
      about: call.company ?? "",
      startsAt: call.startsAt,
      link: null,
    }));
  const own = clients.map((meeting) => ({
    id: meeting.id,
    href: `/tasks/projects/${meeting.projectId}`,
    title: meeting.projectName,
    about:
      meeting.hostId === viewer.id
        ? meeting.title || "Client meeting"
        : `with ${meeting.hostName}`,
    startsAt: meeting.startsAt,
    link: meeting.link || null,
  }));
  return {
    now,
    calendar,
    meetings: [...sales, ...own].sort(
      (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt),
    ),
  };
}

async function getSalesMeetings(viewer: Viewer, now: number, until: number) {
  const week = canSee(viewer, "sales_calendar")
    ? await getCalendarWeek(
        new Date(now).toISOString(),
        new Date(until).toISOString(),
      ).catch(() => null)
    : null;
  const today =
    !week && canSee(viewer, "sales_today")
      ? await getToday().catch(() => null)
      : null;
  return week?.meetings ?? today?.meetings ?? null;
}
