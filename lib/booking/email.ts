import "server-only";

import {
  formatDay,
  formatRange,
  formatShortDay,
  formatTime,
  relativeDay,
  zoneLabel,
} from "@/lib/booking/schedule";
import { googleCalendarUrl } from "@/lib/booking/invite";
import type {
  BookingSettings,
  Meeting,
  MeetingActor,
  MeetingEmailKind,
} from "@/lib/booking/types";
import { site } from "@/lib/content/site";
import {
  cardButton,
  cardLinks,
  cardQuiet,
  cardRows,
  cardText,
  cardWhen,
  emailCard,
  escLines,
  type CardLink,
  type CardRow,
  type CardWhen,
} from "@/lib/email/card";

export type MeetingEmailContext = {
  meeting: Meeting;
  settings: BookingSettings;
  origin: string | null;
  actor: MeetingActor;
  reason?: string | null;
  previousStartsAt?: string | null;
  now?: Date;
};

export type BuiltEmail = { subject: string; html: string; body: string };

type Row = CardRow;

type Layout = {
  origin: string | null;
  preheader: string;
  eyebrow: string;
  heading: string;
  intro: string[];
  when: CardWhen | null;
  rows: Row[];
  button: CardLink | null;
  links: CardLink[];
  quiet: (CardLink & { text: string }) | null;
};

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

export function manageUrl(origin: string | null, token: string) {
  return origin ? `${origin}/book/manage/${token}` : null;
}

function render(layout: Layout) {
  const parts = [
    layout.when ? cardWhen(layout.when) : "",
    layout.rows.length ? cardRows(layout.rows) : "",
    layout.button ? cardButton(layout.button) : "",
    layout.links.length ? cardLinks(layout.links) : "",
    layout.quiet ? cardQuiet(layout.quiet) : "",
  ];
  return emailCard({
    ...layout,
    inner: `${layout.intro.map((text) => cardText(escLines(text))).join("")}\n${parts.join("")}`,
  });
}

function plain(layout: Layout) {
  const out = [layout.heading, "", ...layout.intro.flatMap((t) => [t, ""])];
  if (layout.when) {
    if (layout.when.struck) out.push(`Was: ${layout.when.struck}`);
    out.push(layout.when.day, layout.when.time, layout.when.zone, "");
  }
  for (const row of layout.rows) out.push(`${row.label}: ${row.value}`);
  if (layout.rows.length) out.push("");
  if (layout.button)
    out.push(`${layout.button.label}: ${layout.button.href}`, "");
  for (const link of layout.links) out.push(`${link.label}: ${link.href}`);
  if (layout.quiet)
    out.push(
      "",
      `${layout.quiet.text} ${layout.quiet.label}: ${layout.quiet.href}`,
    );
  out.push("", site.name);
  return out.join("\n");
}

export function finish(subject: string, layout: Layout): BuiltEmail {
  return { subject, html: render(layout), body: plain(layout) };
}

function whenFor(
  context: MeetingEmailContext,
  timezone: string,
): NonNullable<Layout["when"]> {
  const { meeting, previousStartsAt } = context;
  return {
    day: formatDay(meeting.startsAt, timezone),
    time: formatRange(meeting, timezone),
    zone: zoneLabel(meeting.startsAt, timezone),
    struck: previousStartsAt
      ? `${formatDay(previousStartsAt, timezone)}, ${formatTime(previousStartsAt, timezone)}`
      : undefined,
  };
}

export function buildGuestEmail(
  kind: MeetingEmailKind,
  context: MeetingEmailContext,
): BuiltEmail {
  const { meeting, settings, origin, actor, reason } = context;
  const host = settings.hostName;
  const zone = meeting.timezone;
  const short = `${formatShortDay(meeting.startsAt, zone)}, ${formatTime(meeting.startsAt, zone)}`;
  const manage = manageUrl(origin, meeting.token);
  const when = whenFor(context, zone);
  const hello = `Hi ${firstName(meeting.name)},`;

  const join = settings.meetingUrl
    ? { label: "Join the meeting", href: settings.meetingUrl }
    : null;
  const rows: Row[] = settings.meetingUrl
    ? [
        {
          label: "Where",
          value: settings.meetingUrl,
          href: settings.meetingUrl,
        },
      ]
    : [
        {
          label: "Where",
          value: `Online. ${host} will send you the link before the meeting.`,
        },
      ];
  const calendar = {
    label: "Add to Google Calendar",
    href: googleCalendarUrl(meeting, settings),
  };
  const quiet = manage
    ? {
        text: "Need a different time?",
        label: "Reschedule or cancel",
        href: manage,
      }
    : null;

  if (kind === "cancelled") {
    return finish(`Cancelled: your meeting with ${host}, ${short}`, {
      origin,
      preheader: `The meeting on ${short} is cancelled.`,
      eyebrow: "Meeting cancelled",
      heading: `Your meeting with ${host} is cancelled`,
      intro: [
        hello,
        actor === "host"
          ? `${host} had to cancel this meeting. Sorry about that.`
          : "You cancelled this meeting. Nothing else to do.",
        ...(actor === "host" && reason ? [`From ${host}: ${reason}`] : []),
      ],
      when,
      rows: [],
      button: origin
        ? { label: "Pick another time", href: `${origin}/book` }
        : null,
      links: [],
      quiet: null,
    });
  }

  if (kind === "reminder") {
    const day =
      relativeDay(meeting.startsAt, zone, context.now ?? new Date()) ??
      `on ${formatShortDay(meeting.startsAt, zone)}`;
    const at = formatTime(meeting.startsAt, zone);
    return finish(`Reminder: meeting with ${host} ${day} at ${at}`, {
      origin,
      preheader: `${day[0].toUpperCase()}${day.slice(1)} at ${at}, ${zoneLabel(meeting.startsAt, zone)}.`,
      eyebrow: "Reminder",
      heading: `You have a meeting with ${host} ${day} at ${at}`,
      intro: [hello, "A quick reminder about our meeting. See you there."],
      when,
      rows,
      button: join,
      links: [],
      quiet,
    });
  }

  const moved = kind === "moved";
  return finish(
    moved
      ? `New time: your meeting with ${host}, ${short}`
      : `Confirmed: your meeting with ${host}, ${short}`,
    {
      origin,
      preheader: `${when.day}, ${when.time}. ${when.zone}.`,
      eyebrow: moved ? "New time" : "Meeting confirmed",
      heading: moved
        ? `Your meeting with ${host} has a new time`
        : `You are booked with ${host}`,
      intro: [
        hello,
        moved
          ? actor === "host"
            ? `${host} moved this meeting. If the new time does not suit you, pick another one below.`
            : "Your meeting is moved. The old time is free again."
          : "Your meeting is confirmed. The calendar invite is attached.",
        ...(moved && actor === "host" && reason
          ? [`From ${host}: ${reason}`]
          : []),
      ],
      when,
      rows,
      button: join,
      links: [calendar],
      quiet,
    },
  );
}

export function buildHostEmail(
  kind: Exclude<MeetingEmailKind, "reminder">,
  context: MeetingEmailContext,
): BuiltEmail {
  const { meeting, settings, origin, actor, reason } = context;
  const zone = settings.timezone;
  const short = `${formatShortDay(meeting.startsAt, zone)}, ${formatTime(meeting.startsAt, zone)}`;
  const by = actor === "host" ? "You" : meeting.name;

  const copy = {
    booked: {
      subject: `New meeting: ${meeting.name}, ${short}`,
      eyebrow: "New meeting",
      heading: `${meeting.name} booked a meeting`,
    },
    moved: {
      subject: `Moved: ${meeting.name}, now ${short}`,
      eyebrow: "Meeting moved",
      heading: `${by} moved the meeting${actor === "host" ? ` with ${meeting.name}` : ""}`,
    },
    cancelled: {
      subject: `Cancelled: ${meeting.name}, ${short}`,
      eyebrow: "Meeting cancelled",
      heading: `${by} cancelled the meeting${actor === "host" ? ` with ${meeting.name}` : ""}`,
    },
  }[kind];

  return finish(copy.subject, {
    origin,
    preheader: `${short}, ${zoneLabel(meeting.startsAt, zone)}.`,
    eyebrow: copy.eyebrow,
    heading: copy.heading,
    intro: reason ? [`Reason: ${reason}`] : [],
    when: whenFor(context, zone),
    rows: [
      {
        label: "Their time",
        value: `${formatDay(meeting.startsAt, meeting.timezone)}, ${formatRange(meeting, meeting.timezone)}, ${zoneLabel(meeting.startsAt, meeting.timezone)}`,
      },
      { label: "Email", value: meeting.email, href: `mailto:${meeting.email}` },
      ...meeting.answers.map((answer) => ({
        label: answer.label,
        value: answer.value,
      })),
    ],
    button: origin
      ? {
          label: "Open in the dashboard",
          href: `${origin}/super-admin/meetings?open=${meeting.id}`,
        }
      : null,
    links: [],
    quiet: null,
  });
}
