import {
  formatRange,
  formatShortDay,
  formatTime,
  zoneCity,
} from "@/lib/booking/schedule";
import { roleAtCompany } from "@/lib/sales/stages";
import { notesOf, readDoc } from "@/lib/sales/brief";
import type { SharedBrief, SharedNotes } from "@/lib/sales/types";

export const briefPath = (token: string) => `/brief/${token}`;

export const notesPath = (token: string) => `/notes/${token}`;

type Node = { type?: string; content?: unknown[] };

export function countFiles(node: Node): number {
  const own = node.type === "attachment" ? 1 : 0;
  return (
    own +
    (node.content ?? []).reduce<number>(
      (sum, child) => sum + countFiles(child as Node),
      0,
    )
  );
}

export function briefFacts(brief: SharedBrief) {
  const zone = brief.timezone;
  const theirs =
    brief.leadTimezone && brief.leadTimezone !== zone
      ? `${formatTime(brief.startsAt, brief.leadTimezone)} in ${zoneCity(brief.leadTimezone)}`
      : null;
  return {
    title: `Meeting with ${brief.name || "a lead"}`,
    role: roleAtCompany(brief),
    day: formatShortDay(brief.startsAt, zone),
    time: `${formatRange(brief, zone)} ${zoneCity(zone)}`,
    theirs,
    host: brief.host,
  };
}

export function briefDescription(brief: SharedBrief) {
  const facts = briefFacts(brief);
  return [
    `${facts.day}, ${facts.time} time.`,
    facts.role ? `${facts.role}.` : "",
    facts.host ? `Host: ${facts.host}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export function notesFacts(lead: SharedNotes) {
  const zone = lead.timezone;
  const meeting = lead.meeting;
  return {
    title: lead.name || "A lead",
    role: roleAtCompany(lead),
    location: lead.location,
    meeting: meeting
      ? {
          day: formatShortDay(meeting.startsAt, zone),
          time: `${formatRange(meeting, zone)} ${zoneCity(zone)}`,
          host: meeting.host,
        }
      : null,
  };
}

export function notesDescription(lead: SharedNotes) {
  const facts = notesFacts(lead);
  return [
    facts.role ? `${facts.role}.` : "",
    facts.location ? `${facts.location}.` : "",
    facts.meeting
      ? `Meeting ${facts.meeting.day}, ${facts.meeting.time} time.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export function sharedNotesDoc(lead: SharedNotes) {
  const saved = readDoc(lead.notes);
  const doc = notesOf(lead.notes, lead);
  return {
    doc,
    files: saved.content.length ? countFiles(doc) : lead.fileCount,
  };
}
