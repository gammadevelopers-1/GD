import type { Interval } from "@/lib/booking/schedule";

export type InviteMeeting = Interval & {
  id: string;
  name: string;
  email: string;
  sequence: number;
};

export type InviteHost = {
  hostName: string;
  hostEmail: string;
  meetingTitle: string;
  meetingUrl: string | null;
};

export type InviteMethod = "REQUEST" | "CANCEL" | "PUBLISH";

const stamp = (at: string | Date) =>
  new Date(at)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");

const escapeText = (value: string) =>
  value
    .replace(/\\/g, "\\\\")
    .replace(/([,;])/g, "\\$1")
    .replace(/\r?\n/g, "\\n");

const param = (value: string) => `"${value.replace(/["\r\n]/g, "")}"`;

function fold(line: string) {
  const encoder = new TextEncoder();
  const rows: string[] = [];
  let row = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 74) {
      rows.push(row);
      row = " ";
      size = 1;
    }
    row += char;
    size += bytes;
  }
  rows.push(row);
  return rows.join("\r\n");
}

export function meetingHeadline(title: string, hostName: string) {
  return `${title} with ${hostName}`;
}

export function buildInvite(
  meeting: InviteMeeting,
  host: InviteHost,
  method: InviteMethod,
  manageUrl: string | null,
) {
  const notes = [
    host.meetingUrl ? `Join: ${host.meetingUrl}` : "",
    manageUrl ? `Reschedule or cancel: ${manageUrl}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Gamma Developers//Meetings//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${method}`,
    "BEGIN:VEVENT",
    `UID:${meeting.id}@gammadevelopers`,
    `SEQUENCE:${meeting.sequence}`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(meeting.startsAt)}`,
    `DTEND:${stamp(meeting.endsAt)}`,
    `SUMMARY:${escapeText(`${meetingHeadline(host.meetingTitle, host.hostName)} and ${meeting.name}`)}`,
    notes ? `DESCRIPTION:${escapeText(notes)}` : "",
    host.meetingUrl ? `LOCATION:${escapeText(host.meetingUrl)}` : "",
    `ORGANIZER;CN=${param(host.hostName)}:mailto:${host.hostEmail}`,
    method === "PUBLISH"
      ? ""
      : `ATTENDEE;CN=${param(meeting.name)};ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;RSVP=FALSE:mailto:${meeting.email}`,
    `STATUS:${method === "CANCEL" ? "CANCELLED" : "CONFIRMED"}`,
    "TRANSP:OPAQUE",
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return `${lines.filter(Boolean).map(fold).join("\r\n")}\r\n`;
}

export function googleCalendarUrl(
  meeting: Interval,
  host: Pick<InviteHost, "hostName" | "meetingTitle" | "meetingUrl">,
) {
  const url = new URL("https://calendar.google.com/calendar/render");
  url.searchParams.set("action", "TEMPLATE");
  url.searchParams.set(
    "text",
    meetingHeadline(host.meetingTitle, host.hostName),
  );
  url.searchParams.set(
    "dates",
    `${stamp(meeting.startsAt)}/${stamp(meeting.endsAt)}`,
  );
  if (host.meetingUrl) {
    url.searchParams.set("location", host.meetingUrl);
    url.searchParams.set("details", `Join: ${host.meetingUrl}`);
  }
  return url.toString();
}
