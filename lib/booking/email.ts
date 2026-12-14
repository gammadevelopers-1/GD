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

const COLOR = {
  ground: "#f4f4ee",
  dark: "#16181c",
  darkHead: "#ecece4",
  darkDim: "#848a82",
  brand: "#2fe85c",
  ink: "#14171a",
  soft: "#4b5148",
  dim: "#696e66",
  line: "#e1e2da",
  green: "#0d7728",
} as const;

const SANS =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";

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

type Row = { label: string; value: string; href?: string };

type Layout = {
  origin: string | null;
  preheader: string;
  eyebrow: string;
  heading: string;
  intro: string[];
  when: { day: string; time: string; zone: string; struck?: string } | null;
  rows: Row[];
  button: { label: string; href: string } | null;
  links: { label: string; href: string }[];
  quiet: { text: string; label: string; href: string } | null;
};

const esc = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const lines = (value: string) => esc(value).replace(/\r?\n/g, "<br>");

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

export function manageUrl(origin: string | null, token: string) {
  return origin ? `${origin}/book/manage/${token}` : null;
}

function logo(origin: string | null) {
  if (origin?.startsWith("https://"))
    return `<img src="${esc(origin)}/gd-logo-light.png" width="118" height="21" alt="GAMMA" style="display:block;border:0;width:118px;height:21px;color:${COLOR.darkHead};font:800 20px ${SANS};letter-spacing:1px">`;
  return `<span style="font:800 21px ${SANS};letter-spacing:1px;color:${COLOR.darkHead}"><span style="color:${COLOR.brand}">G</span>AMMA</span>`;
}

function render(layout: Layout) {
  const eyebrowStyle = `font:500 10.5px ${MONO};letter-spacing:1.8px;text-transform:uppercase`;

  const when = layout.when
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:26px 0 0;background:${COLOR.ground};border-radius:14px;border-left:4px solid ${COLOR.brand}"><tr><td style="padding:22px 24px">
${layout.when.struck ? `<div style="font:400 14px/1.5 ${SANS};color:${COLOR.dim};text-decoration:line-through;margin:0 0 6px">${esc(layout.when.struck)}</div>` : ""}
<div style="font:700 20px/1.3 ${SANS};letter-spacing:-.4px;color:${COLOR.ink}">${esc(layout.when.day)}</div>
<div style="font:600 17px/1.4 ${SANS};color:${COLOR.green};margin-top:4px">${esc(layout.when.time)}</div>
<div style="font:400 13px/1.5 ${SANS};color:${COLOR.dim};margin-top:4px">${esc(layout.when.zone)}</div>
</td></tr></table>`
    : "";

  const rows = layout.rows.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 0">${layout.rows
        .map(
          (row) =>
            `<tr><td style="padding:12px 0;border-top:1px solid ${COLOR.line}"><div style="${eyebrowStyle};color:${COLOR.dim}">${esc(row.label)}</div><div style="font:400 15px/1.55 ${SANS};color:${COLOR.ink};margin-top:5px;word-break:break-word">${
              row.href
                ? `<a href="${esc(row.href)}" style="color:${COLOR.green}">${lines(row.value)}</a>`
                : lines(row.value)
            }</div></td></tr>`,
        )
        .join("")}</table>`
    : "";

  const button = layout.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 0"><tr><td style="background:${COLOR.brand};border-radius:999px"><a href="${esc(layout.button.href)}" style="display:inline-block;padding:15px 28px;font:700 15px/1 ${SANS};color:${COLOR.ink};text-decoration:none">${esc(layout.button.label)}</a></td></tr></table>`
    : "";

  const links = layout.links.length
    ? `<p style="margin:18px 0 0;font:500 14px/1.6 ${SANS}">${layout.links
        .map(
          (link) =>
            `<a href="${esc(link.href)}" style="color:${COLOR.green};text-decoration:underline">${esc(link.label)}</a>`,
        )
        .join("&nbsp;&nbsp;&nbsp;")}</p>`
    : "";

  const quiet = layout.quiet
    ? `<p style="margin:30px 0 0;padding-top:20px;border-top:1px solid ${COLOR.line};font:400 13px/1.6 ${SANS};color:${COLOR.darkDim}">${esc(layout.quiet.text)} <a href="${esc(layout.quiet.href)}" style="color:${COLOR.darkDim};text-decoration:underline">${esc(layout.quiet.label)}</a></p>`
    : "";

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(layout.heading)}</title></head>
<body style="margin:0;padding:0;background:${COLOR.ground}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(layout.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLOR.ground}"><tr><td align="center" style="padding:32px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px">
<tr><td style="background:${COLOR.dark};border-radius:18px 18px 0 0;padding:24px 32px;border-bottom:3px solid ${COLOR.brand}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="left">${logo(layout.origin)}</td><td align="right" style="${eyebrowStyle};color:${COLOR.darkDim}">${esc(layout.eyebrow)}</td></tr></table>
</td></tr>
<tr><td style="background:#ffffff;border:1px solid ${COLOR.line};border-top:0;border-radius:0 0 18px 18px;padding:34px 32px 32px">
<h1 style="margin:0;font:700 27px/1.18 ${SANS};letter-spacing:-.9px;color:${COLOR.ink}">${esc(layout.heading)}</h1>
${layout.intro.map((text) => `<p style="margin:14px 0 0;font:400 15.5px/1.65 ${SANS};color:${COLOR.soft}">${lines(text)}</p>`).join("")}
${when}${rows}${button}${links}${quiet}
</td></tr>
<tr><td style="padding:22px 32px 0;font:400 12px/1.6 ${SANS};color:${COLOR.darkDim}">${esc(site.name)}<br>${esc(site.address.line1)}, ${esc(site.address.line2)}</td></tr>
</table></td></tr></table></body></html>`;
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
