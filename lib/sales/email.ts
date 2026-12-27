import "server-only";

import { finish, firstName, type BuiltEmail } from "@/lib/booking/email";
import {
  formatDay,
  formatRange,
  formatShortDay,
  formatTime,
  zoneLabel,
} from "@/lib/booking/schedule";
import { site } from "@/lib/content/site";
import { sendEmailQuietly } from "@/lib/notifications/send";
import { docIsEmpty, docText, readDoc } from "@/lib/sales/brief";
import { roleAtCompany } from "@/lib/sales/stages";
import { shortDay, stepLine } from "@/lib/sales/status";
import type { Call, Step } from "@/lib/sales/types";
import { adminRpc } from "@/lib/supabase/admin";

export type CallEmailKind =
  "booked" | "moved" | "failed" | "cancelled" | "soon" | "result" | "no_show";

export function buildCallEmail(
  kind: CallEmailKind,
  input: {
    call: Call;
    origin: string | null;
    timezone: string;
    reason?: string | null;
    lines?: (string | null)[];
  },
): BuiltEmail {
  const { call, origin, timezone, reason } = input;
  const { context } = call;
  const name = call.name;
  const at = formatTime(call.startsAt, timezone);
  const short = `${formatShortDay(call.startsAt, timezone)}, ${at}`;
  const page = !origin
    ? null
    : kind === "result"
      ? `${origin}/sales/meetings/${call.id}?result=${call.id}`
      : kind === "no_show"
        ? `${origin}/sales/people/${call.personId}`
        : `${origin}/sales/meetings/${call.id}`;
  const over = kind === "cancelled" || kind === "result" || kind === "no_show";

  const copy = {
    booked: {
      subject: `Meeting confirmed: ${name}, ${short}`,
      eyebrow: "Meeting confirmed",
      heading: `${call.bookedBy ?? "Someone"} booked a meeting with ${name}`,
      button: "Read the context",
    },
    moved: {
      subject: `New time confirmed: ${name}, ${short}`,
      eyebrow: "New time confirmed",
      heading: `The meeting with ${name} has a new time`,
      button: "Open the meeting",
    },
    failed: {
      subject: `Not on Google Calendar: ${name}, ${short}`,
      eyebrow: "Needs attention",
      heading: `The meeting with ${name} is not on Google Calendar`,
      button: "Open the meeting",
    },
    cancelled: {
      subject: `Cancelled: ${name}, ${short}`,
      eyebrow: "Meeting cancelled",
      heading: `The meeting with ${name} is cancelled`,
      button: "Open the meeting",
    },
    soon: {
      subject: `${name} at ${at}`,
      eyebrow: "Coming up",
      heading: `Your meeting with ${name} is at ${at}`,
      button: "Read the context",
    },
    result: {
      subject: `How did the meeting with ${name} go?`,
      eyebrow: "No result yet",
      heading: `How did the meeting with ${name} go?`,
      button: "Add the result",
    },
    no_show: {
      subject: `${name} did not show up`,
      eyebrow: "No show",
      heading: `${name} did not show up`,
      button: "Find a new time",
    },
  }[kind];

  const context_rows = over
    ? []
    : !docIsEmpty(readDoc(call.brief))
      ? [{ label: "Context", value: docText(readDoc(call.brief)) }]
      : [
          { label: "Who", value: roleAtCompany(context) },
          { label: "Why they are coming", value: context.reason },
          { label: "Background", value: context.background },
          { label: "What they replied", value: context.replySummary },
          {
            label: "LinkedIn",
            value: context.linkedinUrl,
            href: context.linkedinUrl,
          },
        ].filter((row) => row.value);

  return finish(copy.subject, {
    origin,
    preheader: `${short}, ${zoneLabel(call.startsAt, timezone)}.`,
    eyebrow: copy.eyebrow,
    heading: copy.heading,
    intro: [
      kind === "result"
        ? "It still has no result. It takes 2 minutes."
        : kind === "no_show"
          ? "Ask for a new time today. If they do not answer, you get a follow up on day 2 and day 5."
          : null,
      ...(input.lines ?? []),
      reason ? `Reason: ${reason}` : null,
    ].filter((line): line is string => Boolean(line)),
    when: {
      day: formatDay(call.startsAt, timezone),
      time: formatRange(call, timezone),
      zone: zoneLabel(call.startsAt, timezone),
    },
    rows: context_rows,
    button: page ? { label: copy.button, href: page } : null,
    links:
      call.meetUrl && !over && kind !== "failed"
        ? [{ label: "Join Google Meet", href: call.meetUrl }]
        : [],
    quiet: null,
  });
}

// Someone else gave this person something to do.
export function buildAssignedEmail(
  input: {
    personId: string;
    heading: string;
    lines: string[];
    dueOn: string | null;
    from: string;
  },
  origin: string | null,
): BuiltEmail {
  return finish(input.heading, {
    origin,
    preheader: input.lines.join(" "),
    eyebrow: "New follow up",
    heading: input.heading,
    intro: input.lines,
    when: null,
    rows: [
      ...(input.dueOn ? [{ label: "Due", value: shortDay(input.dueOn) }] : []),
      { label: "From", value: input.from },
    ],
    button: origin
      ? {
          label: "Open the lead",
          href: `${origin}/sales/people/${input.personId}`,
        }
      : null,
    links: [],
    quiet: null,
  });
}

export type HotLead = {
  id: string;
  name: string;
  company: string;
  owner: string | null;
  quietSince: string;
  to: string[];
};

export function buildHotEmail(
  lead: HotLead,
  origin: string | null,
  timezone: string,
): BuiltEmail {
  const name = lead.name || "A lead";
  const since = formatShortDay(lead.quietSince, timezone);
  return finish(`${name} is hot and has gone quiet`, {
    origin,
    preheader: `Nothing has happened since ${since}.`,
    eyebrow: "Hot lead",
    heading: `${name} is hot and has gone quiet`,
    intro: [`Nothing has happened since ${since}. Plan the next step.`],
    when: null,
    rows: [
      { label: "Company", value: lead.company },
      { label: "Owner", value: lead.owner ?? "" },
    ].filter((row) => row.value),
    button: origin
      ? { label: "Open the lead", href: `${origin}/sales/people/${lead.id}` }
      : null,
    links: [],
    quiet: null,
  });
}

export type Digest = {
  name: string;
  email: string | null;
  steps: (Step & { late: boolean })[];
  late: number;
  followUps?: number;
  messages: number;
};

const count = (total: number, one: string, many: string) =>
  `${total} ${total === 1 ? one : many}`;

export function buildDigestEmail(
  digest: Digest,
  origin: string | null,
): BuiltEmail {
  const followUps = digest.followUps ?? 0;
  const items = digest.steps.length - followUps;
  const parts = [
    followUps ? count(followUps, "follow up", "follow ups") : "",
    items ? count(items, "action item", "action items") : "",
    digest.late ? `${digest.late} overdue` : "",
    digest.messages ? count(digest.messages, "message", "messages") : "",
  ].filter(Boolean);

  return finish(`Today in sales: ${parts.join(", ")}`, {
    origin,
    preheader: digest.steps
      .slice(0, 3)
      .map((step) => stepLine(step))
      .join(". "),
    eyebrow: "Today",
    heading: `${firstName(digest.name)}, ${parts.join(", ")}`,
    intro: digest.messages
      ? [
          `${count(digest.messages, "LinkedIn message is", "LinkedIn messages are")} due today.`,
        ]
      : [],
    when: null,
    rows: digest.steps.slice(0, 40).map((step) => ({
      label: `${step.late ? "Overdue" : "Today"}${step.dueOn ? `, ${shortDay(step.dueOn)}` : ""}, ${step.side === "theirs" ? "promised by them" : (step.owner ?? "no owner")}`,
      value: stepLine(step),
      href: origin ? `${origin}/sales/people/${step.personId}` : undefined,
    })),
    button: origin ? { label: "Open Alerts", href: `${origin}/sales` } : null,
    links: [],
    quiet: null,
  });
}

export async function mail(to: string | string[] | null, email: BuiltEmail) {
  if (!to || (Array.isArray(to) && !to.length)) return false;
  const send = () =>
    sendEmailQuietly({
      to,
      subject: email.subject,
      body: email.body,
      html: email.html,
      fromName: `${site.name} Sales`,
    });
  const first = await send();
  return first.sent || (await send()).sent;
}

export async function mailPerson(profileId: string | null, email: BuiltEmail) {
  if (!profileId) return false;
  const result = await adminRpc("app_sales_email", { target: profileId });
  return mail(result.ok ? (result.data as string | null) : null, email);
}
