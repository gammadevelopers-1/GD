import "server-only";

import { finish, firstName, type BuiltEmail } from "@/lib/booking/email";
import {
  formatDay,
  formatRange,
  formatShortDay,
  formatTime,
  zoneLabel,
} from "@/lib/booking/schedule";
import { clientPage } from "@/lib/clients/pages";
import { paymentText, type ClientPayment } from "@/lib/clients/payments";
import { formatMoney } from "@/lib/company/money";
import { formatDate } from "@/lib/projects/format";

export type MeetingLetter = {
  kind: "booked" | "moved" | "cancelled" | "day" | "morning";
  name: string;
  timezone: string;
  project: string;
  projectName: string;
  title: string;
  hostName: string;
  startsAt: string;
  endsAt: string;
  link: string;
  note: string;
};

export function meetingEmail(
  letter: MeetingLetter,
  origin: string | null,
): BuiltEmail {
  const { kind, hostName, startsAt, timezone } = letter;
  const short = `${formatShortDay(startsAt, timezone)}, ${formatTime(startsAt, timezone)}`;
  const copy = {
    booked: {
      subject: `Meeting with ${hostName}, ${short}`,
      eyebrow: "New meeting",
      heading: `You have a meeting with ${hostName}`,
    },
    moved: {
      subject: `New time: meeting with ${hostName}, ${short}`,
      eyebrow: "New time",
      heading: `Your meeting with ${hostName} has a new time`,
    },
    cancelled: {
      subject: `Cancelled: meeting with ${hostName}, ${short}`,
      eyebrow: "Cancelled",
      heading: `Your meeting with ${hostName} is cancelled`,
    },
    day: {
      subject: `Reminder: meeting with ${hostName}, ${short}`,
      eyebrow: "Reminder",
      heading: `Your meeting with ${hostName} is in one day`,
    },
    morning: {
      subject: `Today at ${formatTime(startsAt, timezone)}: meeting with ${hostName}`,
      eyebrow: "Today",
      heading: `Your meeting with ${hostName} is at ${formatTime(startsAt, timezone)}`,
    },
  }[kind];
  const over = kind === "cancelled";

  return finish(copy.subject, {
    origin,
    preheader: `${short}, ${zoneLabel(startsAt, timezone)}.`,
    eyebrow: copy.eyebrow,
    heading: copy.heading,
    intro: [`Hi ${firstName(letter.name)},`],
    when: {
      day: formatDay(startsAt, timezone),
      time: formatRange(letter, timezone),
      zone: zoneLabel(startsAt, timezone),
    },
    rows: [
      { label: "Project", value: letter.projectName },
      { label: "About", value: letter.title },
      { label: "Note", value: over ? "" : letter.note },
    ].filter((row) => row.value),
    button:
      letter.link && !over
        ? { label: "Join the meeting", href: letter.link }
        : origin
          ? {
              label: "Open your dashboard",
              href: `${origin}${clientPage(letter.project)}`,
            }
          : null,
    links: [],
    quiet: null,
  });
}

export type ContractLetter = {
  title: string;
  label: string;
  contract: string;
  project: string;
  project_name: string;
  sent_by: string;
  reason: string;
  first: boolean;
  clients: { name: string; email: string }[];
};

export function contractEmail(
  letter: ContractLetter,
  name: string,
  origin: string | null,
): BuiltEmail {
  const { sent_by: by, title, label, first } = letter;
  const heading = first
    ? `${by} sent you a contract`
    : `${by} sent a revision of ${title}`;
  return finish(`${heading}, ${label}`, {
    origin,
    preheader: "Please read it and answer.",
    eyebrow: "Contract",
    heading,
    intro: [
      `Hi ${firstName(name)},`,
      first
        ? "Please read it. You can approve it or say what should change."
        : "You can see line by line what changed. Then approve it or say what should change.",
    ],
    when: null,
    rows: [
      { label: "Project", value: letter.project_name },
      { label: "Contract", value: `${title}, ${label}` },
      { label: "Why it changed", value: first ? "" : letter.reason },
    ].filter((row) => row.value),
    button: origin
      ? {
          label: "Read it",
          href: `${origin}${clientPage(letter.project, `/contract/${letter.contract}`)}`,
        }
      : null,
    links: [],
    quiet: null,
  });
}

export type PaymentLetter = Pick<
  ClientPayment,
  "title" | "amount" | "currency" | "dueOn" | "note"
> & { project: string; projectName: string };

export function paymentEmail(
  letter: PaymentLetter,
  name: string,
  origin: string | null,
): BuiltEmail {
  return finish(`Payment reminder: ${letter.title}`, {
    origin,
    preheader: `${paymentText(letter)}.`,
    eyebrow: "Payment",
    heading: `Payment of ${formatMoney(letter.amount, letter.currency)}`,
    intro: [
      `Hi ${firstName(name)},`,
      `This is a reminder about the payment for ${letter.projectName}. If you already paid, you do not need to do anything.`,
    ],
    when: null,
    rows: [
      { label: "For", value: letter.title },
      { label: "Due", value: letter.dueOn ? formatDate(letter.dueOn) : "" },
      { label: "Note", value: letter.note },
    ].filter((row) => row.value),
    button: origin
      ? {
          label: "Open your dashboard",
          href: `${origin}${clientPage(letter.project)}`,
        }
      : null,
    links: [],
    quiet: null,
  });
}
