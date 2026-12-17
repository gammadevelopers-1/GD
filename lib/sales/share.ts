import {
  formatRange,
  formatShortDay,
  formatTime,
  zoneCity,
} from "@/lib/booking/schedule";
import { roleAtCompany } from "@/lib/sales/stages";
import type { SharedBrief } from "@/lib/sales/types";

export const briefPath = (token: string) => `/brief/${token}`;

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
