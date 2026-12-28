import "server-only";

import { bookingOrigin } from "@/lib/booking/notify";
import { meetingEmail, type MeetingLetter } from "@/lib/clients/letters";
import { mailClient } from "@/lib/clients/mail";
import type { GoogleEvent } from "@/lib/google/calendar";
import { pushNews } from "@/lib/notifications/push";
import { hostCalendar } from "@/lib/sales/google";
import { adminRpc } from "@/lib/supabase/admin";

type Saved = {
  id: string;
  project: string;
  project_name: string;
  title: string;
  starts_at: string;
  ends_at: string;
  host_name: string;
  host_email: string | null;
  link: string;
  note: string;
  status: "booked" | "cancelled";
  google_event_id: string | null;
  clients: { name: string; email: string; timezone: string }[];
};

async function find(id: string) {
  const result = await adminRpc("app_client_meeting_mail", { target: id });
  if (!result.ok) console.error("[meetings] read", result.message);
  return result.ok ? (result.data as Saved | null) : null;
}

const summaryOf = (meeting: Saved) =>
  meeting.title
    ? `${meeting.project_name}: ${meeting.title}`
    : `${meeting.project_name} with ${meeting.host_name}`;

// Puts it on the shared Google Calendar, which makes the Meet link and invites the client.
async function toCalendar(
  meeting: Saved,
): Promise<{ invited: boolean; meet: string | null }> {
  const missed = { invited: false, meet: null };
  const calendar = await hostCalendar();
  if (!calendar) return missed;
  const id = meeting.google_event_id ?? meeting.id.replaceAll("-", "");
  try {
    if (meeting.status === "cancelled") {
      if (!meeting.google_event_id) return missed;
      await calendar.remove(id);
      return { invited: true, meet: null };
    }
    const guests = [
      ...meeting.clients.map((client) => client.email),
      meeting.host_email,
    ].filter((email): email is string => Boolean(email));
    const event = {
      summary: summaryOf(meeting),
      description: [meeting.note, meeting.link].filter(Boolean).join("\n\n"),
      start: { dateTime: meeting.starts_at },
      end: { dateTime: meeting.ends_at },
      attendees: [...new Set(guests)].map((email) => ({ email })),
      guestsCanSeeOtherGuests: false,
    };
    const there = meeting.google_event_id ? await calendar.find(id) : null;
    const saved: GoogleEvent = there
      ? await calendar.change(id, { ...event, status: "confirmed" })
      : await calendar.create({
          ...event,
          id,
          ...(meeting.link
            ? null
            : {
                conferenceData: {
                  createRequest: {
                    requestId: meeting.id,
                    conferenceSolutionKey: { type: "hangoutsMeet" },
                  },
                },
              }),
        });
    await adminRpc("app_client_meeting_synced", {
      target: meeting.id,
      event_id: id,
      meet_url: saved.hangoutLink ?? null,
    });
    return { invited: true, meet: saved.hangoutLink ?? null };
  } catch (error) {
    console.error("[meetings] google", error);
    return missed;
  }
}

const letterFor = (
  meeting: Saved,
  client: Saved["clients"][number],
  kind: MeetingLetter["kind"],
  link: string,
): MeetingLetter => ({
  kind,
  name: client.name,
  timezone: client.timezone,
  project: meeting.project,
  projectName: meeting.project_name,
  title: meeting.title,
  hostName: meeting.host_name,
  startsAt: meeting.starts_at,
  endsAt: meeting.ends_at,
  link,
  note: meeting.note,
});

// After a booking, a new time or a cancel. Google writes to the client when it can, if not we do.
export async function tellMeeting(
  id: string,
  kind: "booked" | "moved" | "cancelled" | null,
) {
  const pushing = pushNews();
  const [origin, meeting] = await Promise.all([bookingOrigin(), find(id)]);
  if (meeting) {
    const { invited, meet } = await toCalendar(meeting);
    const link = meeting.link || meet || "";
    if (kind && !invited)
      await Promise.all(
        meeting.clients.map((client) =>
          mailClient(
            client.email,
            meetingEmail(letterFor(meeting, client, kind, link), origin),
          ),
        ),
      );
  }
  await pushing;
}

type Due = {
  kind: "day" | "morning";
  email: string;
  name: string;
  timezone: string;
  project: string;
  project_name: string;
  title: string;
  host_name: string;
  starts_at: string;
  ends_at: string;
  link: string;
  note: string;
};

// One day before, and at 8 in the client's morning on the day.
export async function remindClients(origin: string | null) {
  const result = await adminRpc("app_client_meeting_due", {});
  if (!result.ok) {
    console.error("[meetings] reminders", result.message);
    return 0;
  }
  const due = result.data as Due[];
  await Promise.all(
    due.map((item) =>
      mailClient(
        item.email,
        meetingEmail(
          {
            kind: item.kind,
            name: item.name,
            timezone: item.timezone,
            project: item.project,
            projectName: item.project_name,
            title: item.title,
            hostName: item.host_name,
            startsAt: item.starts_at,
            endsAt: item.ends_at,
            link: item.link,
            note: item.note,
          },
          origin,
        ),
      ),
    ),
  );
  return due.length;
}
