import { isTimezone } from "@/lib/booking/schedule";
import { cleanLink, cleanLinkedin } from "@/lib/sales/linkedin";
import { ROLE_KINDS, type RoleKind } from "@/lib/sales/stages";

export type PersonInput = {
  fullName: string;
  linkedinUrl: string;
  chatUrl: string;
  company: string;
  roleKind: RoleKind | "";
  jobTitle: string;
  email: string;
  phone: string;
  location: string;
  timezone: string;
  background: string;
  reason: string;
  replySummary: string;
  offered: string;
  profileId: string;
  campaignId: string;
};

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const LIMITS: Partial<Record<keyof PersonInput, number>> = {
  fullName: 160,
  company: 200,
  jobTitle: 200,
  phone: 40,
  location: 200,
  background: 8000,
  reason: 4000,
  replySummary: 8000,
  offered: 4000,
};

export function readPerson(
  input: Partial<PersonInput>,
): { ok: true; value: Partial<PersonInput> } | { ok: false; message: string } {
  const value: Partial<PersonInput> = {};
  for (const [key, raw] of Object.entries(input) as [
    keyof PersonInput,
    unknown,
  ][]) {
    if (typeof raw !== "string") continue;
    const limit = LIMITS[key];
    const text = raw.trim();
    if (limit && text.length > limit)
      return { ok: false, message: "One of the fields is too long." };
    Object.assign(value, { [key]: text });
  }

  if ("fullName" in value && !value.fullName)
    return { ok: false, message: "Add the name." };
  if ("linkedinUrl" in value) {
    const url = cleanLinkedin(value.linkedinUrl);
    if (!url)
      return {
        ok: false,
        message: "Add a LinkedIn profile link, like linkedin.com/in/name.",
      };
    value.linkedinUrl = url;
  }
  if (value.chatUrl) {
    const url = cleanLink(value.chatUrl);
    if (!url?.startsWith("https://"))
      return { ok: false, message: "The chat link is not a valid link." };
    value.chatUrl = url;
  }
  if (value.email && !EMAIL.test(value.email))
    return { ok: false, message: "That email does not look right." };
  if (value.timezone && !isTimezone(value.timezone))
    return { ok: false, message: "Pick a time zone from the list." };
  if (value.roleKind && !ROLE_KINDS.includes(value.roleKind as RoleKind))
    return { ok: false, message: "Pick a role." };
  return { ok: true, value };
}
