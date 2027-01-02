import "server-only";

import {
  addDays,
  dayKey,
  formatDay,
  formatRange,
  formatShortDay,
  formatTime,
  listSlots,
  zoneLabel,
  zonedToUtc,
  type Interval,
  type ScheduleRules,
} from "@/lib/booking/schedule";
import {
  calendarProblem,
  interviewerCalendar,
  noteCalendarHealth,
} from "@/lib/hiring/calendar";
import {
  fillWords,
  INVITE_BODY,
  INVITE_SUBJECT,
  NO_SENDER,
  type InviteEmail,
  type WeekHours,
} from "@/lib/hiring/fields";
import { emailCandidate, emailInterviewer } from "@/lib/hiring/mail";
import { pushNews } from "@/lib/notifications/push";
import { configuredOrigin } from "@/lib/site/origin";
import { adminRpc } from "@/lib/supabase/admin";

// Interview scheduling: a candidate's private link shows the times free on
// the interviewer's own Google Calendar, inside the interviewer's hours for
// that campaign (202701020002). Invites from before those hours keep the days
// and hours they were sent with.

export type Booking = {
  id: string;
  token: string;
  status: "invited" | "booked" | "cancelled";
  applicationId: string;
  campaignId: string;
  interviewerId: string;
  interviewerKind: "team" | "outside";
  interviewerName: string;
  interviewerEmail: string;
  durationMinutes: number;
  timezone: string;
  fromDate: string;
  toDate: string;
  weekdays: number[];
  dayFrom: string;
  dayTo: string;
  message: string;
  startsAt: string | null;
  endsAt: string | null;
  googleEventId: string | null;
  meetUrl: string | null;
  createdBy: string | null;
  candidateName: string;
  candidateEmail: string;
  role: string;
  roleOpen: boolean;
  usesHours: boolean;
  // The interviewer's hours now. Null when they took them away.
  hours: WeekHours | null;
  senderName: string;
};

// No booking closer than this to now.
const NOTICE_HOURS = 3;
// Older invites leave a gap around other meetings. Interview hours do not:
// the next interview starts when the last one ends.
const GAP_MINUTES = 10;
const DAY = 24 * 60 * 60 * 1000;

async function fetchBooking(wanted: string, byId: boolean) {
  const result = await adminRpc("app_hiring_booking_get", {
    wanted,
    by_id: byId,
  });
  return result.ok ? (result.data as Booking | null) : null;
}

// By the candidate's private link.
export const bookingByToken = (token: string) =>
  token.length >= 20 && token.length <= 80 ? fetchBooking(token, false) : null;
export const bookingById = (id: string) => fetchBooking(id, true);

export const interviewUrl = (origin: string, token: string) =>
  `${origin}/interview/${token}`;

export function zoneName(at: string | Date, timezone: string) {
  return timezone === "Asia/Karachi"
    ? "Pakistan time"
    : zoneLabel(at, timezone);
}

export function whenText(
  booking: Pick<Booking, "startsAt" | "endsAt" | "timezone">,
) {
  if (!booking.startsAt || !booking.endsAt) return "";
  const meeting = { startsAt: booking.startsAt, endsAt: booking.endsAt };
  return `${formatDay(booking.startsAt, booking.timezone)}, ${formatRange(meeting, booking.timezone)} (${zoneName(booking.startsAt, booking.timezone)})`;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

// Interviews one after the other, from the start of each window.
function hoursRules(
  hours: WeekHours,
  minutes: number,
  timezone: string,
  days: number,
): ScheduleRules {
  return {
    timezone,
    weeklyHours: hours,
    daysOff: [],
    durationMinutes: minutes,
    stepMinutes: minutes,
    bufferMinutes: 0,
    minNoticeHours: NOTICE_HOURS,
    maxDaysAhead: days,
    isAccepting: true,
  };
}

function rulesOf(booking: Booking, now: Date): ScheduleRules {
  const today = dayKey(now, booking.timezone);
  const span = Math.round(
    (Date.parse(`${booking.toDate}T00:00:00Z`) -
      Date.parse(`${today}T00:00:00Z`)) /
      DAY,
  );
  if (booking.usesHours)
    return hoursRules(
      booking.hours ?? {},
      booking.durationMinutes,
      booking.timezone,
      Math.max(0, span) + 1,
    );
  return {
    timezone: booking.timezone,
    weeklyHours: Object.fromEntries(
      booking.weekdays.map((day) => [
        String(day),
        [[booking.dayFrom, booking.dayTo] as [string, string]],
      ]),
    ),
    daysOff: [],
    durationMinutes: booking.durationMinutes,
    stepMinutes: booking.durationMinutes % 30 ? 15 : 30,
    bufferMinutes: GAP_MINUTES,
    minNoticeHours: NOTICE_HOURS,
    maxDaysAhead: Math.max(0, span) + 1,
    isAccepting: true,
  };
}

type NoTimes = { ok: false; reason: "no-calendar" | "calendar" };
export type SlotsResult = { ok: true; slots: string[] } | NoTimes;

// When an interviewer is taken: meetings on their Google Calendar, and the
// interviews booked with them on any campaign.
async function busyTimes(
  person: string,
  from: string,
  to: string,
  booking: Booking | null = null,
): Promise<{ ok: true; busy: Interval[] } | NoTimes> {
  const found = await interviewerCalendar(person);
  if (!found) return { ok: false, reason: "no-calendar" };
  let busy: Interval[];
  try {
    busy = await found.calendar.busy(from, to);
    if (found.source === "own") await noteCalendarHealth(person, null);
  } catch (error) {
    if (found.source === "own")
      await noteCalendarHealth(person, calendarProblem(error));
    return { ok: false, reason: "calendar" };
  }
  // Its own booked time sits on the calendar too; moving it is not blocked
  // by itself.
  if (booking?.status === "booked" && booking.startsAt && booking.endsAt) {
    const own = [booking.startsAt, booking.endsAt].map((at) =>
      new Date(at).toISOString(),
    );
    busy = busy.filter(
      (slot) => !(slot.startsAt === own[0] && slot.endsAt === own[1]),
    );
  }
  const others = await adminRpc("app_hiring_booking_busy", {
    interviewer: person,
    from_at: from,
    to_at: to,
    except_booking: booking?.id ?? null,
  });
  if (others.ok && Array.isArray(others.data))
    for (const row of others.data as { starts_at: string; ends_at: string }[])
      busy.push({ startsAt: row.starts_at, endsAt: row.ends_at });
  return { ok: true, busy };
}

export type HoursPreview = {
  timezone: string;
  days: { date: string; times: { at: string; free: boolean }[] }[];
};

// What candidates would see for these hours over the next days, with the
// times that clash with something else marked.
export async function previewHours(
  person: string,
  input: { minutes: number; hours: WeekHours },
  timezone: string,
  days: number,
  now = new Date(),
): Promise<{ ok: true; preview: HoursPreview } | NoTimes> {
  const rules = hoursRules(input.hours, input.minutes, timezone, days);
  const all = listSlots({ rules, busy: [], blocks: [], now });
  const taken = await busyTimes(
    person,
    now.toISOString(),
    new Date(now.getTime() + (days + 2) * DAY).toISOString(),
  );
  if (!taken.ok) return taken;
  const free = new Set(listSlots({ rules, busy: taken.busy, blocks: [], now }));
  const byDay = new Map<string, { at: string; free: boolean }[]>();
  for (const at of all) {
    const date = dayKey(at, timezone);
    byDay.set(date, [...(byDay.get(date) ?? []), { at, free: free.has(at) }]);
  }
  return {
    ok: true,
    preview: {
      timezone,
      days: [...byDay].map(([date, times]) => ({ date, times })),
    },
  };
}

// The times the candidate may pick right now.
export async function openSlots(
  booking: Booking,
  now = new Date(),
): Promise<SlotsResult> {
  const from = now.toISOString();
  const to = zonedToUtc(
    addDays(booking.toDate, 1),
    "00:00",
    booking.timezone,
  ).toISOString();
  if (to <= from) return { ok: true, slots: [] };
  const taken = await busyTimes(booking.interviewerId, from, to, booking);
  if (!taken.ok) return taken;

  const slots = listSlots({
    rules: rulesOf(booking, now),
    busy: taken.busy,
    blocks: [],
    now,
  }).filter((at) => {
    const date = dayKey(at, booking.timezone);
    return date >= booking.fromDate && date <= booking.toDate;
  });
  return { ok: true, slots };
}

export type BookResult =
  { ok: true; booking: Booking; moved: boolean } | { ok: false; error: string };

const GONE =
  "This interview link is no longer active. Reply to our email if you still want to talk.";

// The candidate picks a time (or a new one).
export async function bookSlot(
  token: string,
  startsAt: string,
): Promise<BookResult> {
  const booking = await bookingByToken(token);
  if (!booking || booking.status === "cancelled")
    return { ok: false, error: GONE };
  const start = new Date(startsAt);
  if (Number.isNaN(start.getTime()))
    return { ok: false, error: "Pick one of the times shown." };

  const open = await openSlots(booking);
  if (!open.ok)
    return {
      ok: false,
      error:
        "The times cannot be checked right now. Try again in a few minutes.",
    };
  const starts = start.toISOString();
  if (!open.slots.includes(starts))
    return {
      ok: false,
      error: "That time is no longer free. Pick another one.",
    };
  const ends = new Date(
    start.getTime() + booking.durationMinutes * 60_000,
  ).toISOString();

  const claim = await adminRpc("app_hiring_booking_claim", {
    booking: booking.id,
    starts,
    ends,
  });
  const claimed = claim.ok
    ? (claim.data as {
        ok: boolean;
        reason?: string;
        wasStatus?: string;
        wasStartsAt?: string | null;
        wasEndsAt?: string | null;
      })
    : null;
  if (!claimed?.ok)
    return {
      ok: false,
      error:
        claimed?.reason === "gone"
          ? GONE
          : claimed?.reason === "taken"
            ? "That time was just taken. Pick another one."
            : "The booking did not go through. Try again in a minute.",
    };
  const restore = () =>
    adminRpc("app_hiring_booking_restore", {
      booking: booking.id,
      was_status: claimed.wasStatus ?? "invited",
      was_starts: claimed.wasStartsAt ?? null,
      was_ends: claimed.wasEndsAt ?? null,
    });

  const found = await interviewerCalendar(booking.interviewerId);
  if (!found) {
    await restore();
    return {
      ok: false,
      error: "The booking did not go through. Try again in a few minutes.",
    };
  }
  const origin = configuredOrigin() ?? "";
  const time = {
    start: { dateTime: starts, timeZone: booking.timezone },
    end: { dateTime: ends, timeZone: booking.timezone },
  };
  try {
    const existing = booking.googleEventId
      ? await found.calendar.find(booking.googleEventId)
      : null;
    const made =
      existing && existing.status !== "cancelled"
        ? await found.calendar.change(existing.id, time)
        : await found.calendar.create({
            summary: `Interview with Gamma Developers: ${booking.role}`,
            description: [
              `${booking.candidateName}'s interview for ${booking.role} with ${booking.interviewerName}.`,
              "Join with the Google Meet link in this invite.",
              origin
                ? `To pick another time or cancel: ${interviewUrl(origin, booking.token)}`
                : null,
            ]
              .filter(Boolean)
              .join("\n\n"),
            ...time,
            attendees: [
              {
                email: booking.candidateEmail,
                displayName: booking.candidateName,
              },
            ],
            guestsCanInviteOthers: false,
            guestsCanModify: false,
            conferenceData: {
              createRequest: {
                requestId: `${booking.id}-${Date.now()}`,
                conferenceSolutionKey: { type: "hangoutsMeet" },
              },
            },
          });
    await adminRpc("app_hiring_booking_event", {
      booking: booking.id,
      event_id: made.id,
      meet: made.hangoutLink ?? null,
    });
  } catch (error) {
    if (found.source === "own")
      await noteCalendarHealth(booking.interviewerId, calendarProblem(error));
    else console.error("[hiring] booking", calendarProblem(error));
    await restore();
    return {
      ok: false,
      error: "The booking did not go through. Try again in a few minutes.",
    };
  }

  const fresh = (await bookingById(booking.id)) ?? booking;
  return { ok: true, booking: fresh, moved: booking.status === "booked" };
}

// Cancels an invite or a booked interview, and its calendar event.
export async function cancelBooking(
  booking: Booking,
  by: "candidate" | "team",
  actor: string | null = null,
) {
  await adminRpc(
    "app_hiring_booking_cancel",
    { booking: booking.id, by_whom: by },
    actor,
  );
  if (!booking.googleEventId) return;
  const found = await interviewerCalendar(booking.interviewerId);
  try {
    await found?.calendar.remove(booking.googleEventId);
  } catch (error) {
    console.error("[hiring] cancel", calendarProblem(error));
  }
}

// Where the interviewer opens the applicant.
function applicantPlace(booking: Booking, origin: string) {
  return `${origin}${booking.interviewerKind === "outside" ? "/portal" : ""}/hiring/${booking.campaignId}/${booking.applicationId}`;
}

// The campaign's invite email, filled in for one person.
export function inviteEmail(
  booking: Booking,
  origin: string,
  template: Pick<InviteEmail, "subject" | "body">,
) {
  const words = {
    "first name": firstName(booking.candidateName),
    role: booking.role,
    interviewer: booking.interviewerName,
    length: `${booking.durationMinutes} minute`,
    link: interviewUrl(origin, booking.token),
    sender: booking.senderName || NO_SENDER,
  };
  return {
    subject: fillWords(template.subject || INVITE_SUBJECT, words),
    body: fillWords(template.body || INVITE_BODY, words),
  };
}

// Emails about the interview come from the same person as the invite.
const signOff = (booking: Booking) =>
  booking.senderName
    ? `${booking.senderName}\nGamma Developers`
    : "Gamma Developers Hiring";

// After a booking or a move: the candidate, the interviewer and the bell.
export async function tellBooked(booking: Booking, moved: boolean) {
  const origin = configuredOrigin() ?? "";
  const when = whenText(booking);
  const meet = booking.meetUrl
    ? `Google Meet: ${booking.meetUrl}`
    : "Google Meet: the link is in your calendar invite.";
  await emailCandidate({
    to: booking.candidateEmail,
    fromName: booking.senderName,
    subject: `${moved ? "Your interview has moved" : "Your interview is booked"}: ${formatShortDay(booking.startsAt!, booking.timezone)}, ${formatTime(booking.startsAt!, booking.timezone)}`,
    body: [
      `Hi ${firstName(booking.candidateName)},`,
      `Your interview for ${booking.role} ${moved ? "is now" : "is booked"}:`,
      `When: ${when}\nWith: ${booking.interviewerName}\n${meet}`,
      origin
        ? `To pick another time or cancel: ${interviewUrl(origin, booking.token)}`
        : null,
      signOff(booking),
    ]
      .filter(Boolean)
      .join("\n\n"),
  });
  const heading = `${booking.candidateName} ${moved ? "moved their interview" : "booked an interview"}`;
  await emailInterviewer({
    to: booking.interviewerEmail,
    subject: `${heading}: ${formatShortDay(booking.startsAt!, booking.timezone)}, ${formatTime(booking.startsAt!, booking.timezone)}`,
    body: [
      `${heading} for ${booking.role}.`,
      `When: ${when}${booking.meetUrl ? `\nGoogle Meet: ${booking.meetUrl}` : ""}`,
      "It is on your Google Calendar. The interview guide and the applicant are here:",
      applicantPlace(booking, origin),
    ].join("\n\n"),
  });
  await adminRpc("app_hiring_booking_alert", {
    booking: booking.id,
    heading,
    detail: `${booking.role}: ${when}`,
  });
  await pushNews().catch(() => null);
}

export async function tellCancelled(
  booking: Booking,
  by: "candidate" | "team",
) {
  const origin = configuredOrigin() ?? "";
  const when = whenText(booking);
  if (by === "team") {
    await emailCandidate({
      to: booking.candidateEmail,
      fromName: booking.senderName,
      subject: `Your interview for ${booking.role} is cancelled`,
      body: [
        `Hi ${firstName(booking.candidateName)},`,
        booking.status === "booked" && when
          ? `We have had to cancel your interview for ${booking.role} on ${when}. We will be in touch.`
          : `The interview invite for ${booking.role} is no longer open. We will be in touch.`,
        signOff(booking),
      ].join("\n\n"),
    });
    return;
  }
  const heading = `${booking.candidateName} cancelled their interview`;
  await emailInterviewer({
    to: booking.interviewerEmail,
    subject: heading,
    body: [
      `${heading} for ${booking.role}${when ? ` (${when})` : ""}. It is off your calendar.`,
      applicantPlace(booking, origin),
    ].join("\n\n"),
  });
  await adminRpc("app_hiring_booking_alert", {
    booking: booking.id,
    heading,
    detail: booking.role,
  });
  await pushNews().catch(() => null);
}

export function reminderEmail(booking: Booking, origin: string) {
  return {
    subject: `Reminder: your interview today at ${formatTime(booking.startsAt!, booking.timezone)}`,
    body: [
      `Hi ${firstName(booking.candidateName)},`,
      `A reminder of your interview for ${booking.role} with ${booking.interviewerName}:`,
      `When: ${whenText(booking)}\n${booking.meetUrl ? `Google Meet: ${booking.meetUrl}` : "Google Meet: the link is in your calendar invite."}`,
      origin
        ? `Something came up? Pick another time or cancel: ${interviewUrl(origin, booking.token)}`
        : null,
      signOff(booking),
    ]
      .filter(Boolean)
      .join("\n\n"),
  };
}
