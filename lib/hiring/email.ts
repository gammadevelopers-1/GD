import {
  formatDay,
  formatRange,
  formatShortDay,
  formatTime,
  zoneLabel,
} from "@/lib/booking/schedule";
import {
  cardButton,
  cardLink,
  cardRows,
  cardSender,
  cardText,
  cardWhen,
  emailCard,
  esc,
  type CardRow,
} from "@/lib/email/card";
import { fillWords, NO_SENDER, type EmailText } from "@/lib/hiring/fields";

// Draws a campaign's email template. The template is plain text: a line that
// holds only a link becomes a button, "When: [when]" the time card, and
// "With: [interviewer]" a row. The preview draws it the same way.

export type EmailBooking = {
  candidateName: string;
  role: string;
  interviewerName: string;
  durationMinutes: number;
  senderName: string;
  timezone: string;
  startsAt: string | null;
  endsAt: string | null;
  meetUrl: string | null;
};

const LINKS: Record<string, string> = {
  link: "Pick a time",
  "meet link": "Join Google Meet",
  "change link": "Pick another time or cancel",
};

const isUrl = (value: string | undefined) => /^https?:\/\//.test(value ?? "");
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

export function zoneName(at: string | Date, timezone: string) {
  return timezone === "Asia/Karachi"
    ? "Pakistan time"
    : zoneLabel(at, timezone);
}

type Times = Pick<EmailBooking, "startsAt" | "endsAt" | "timezone">;

export function whenCard({ startsAt, endsAt, timezone }: Times) {
  if (!startsAt || !endsAt) return null;
  return {
    day: formatDay(startsAt, timezone),
    time: formatRange({ startsAt, endsAt }, timezone),
    zone: zoneName(startsAt, timezone),
  };
}

export function whenText(booking: Times) {
  const when = whenCard(booking);
  return when ? `${when.day}, ${when.time} (${when.zone})` : "";
}

// One line: words filled in, and links as links.
function inline(text: string, words: Record<string, string>) {
  return text
    .split(/(\[[a-z ]+\]|https?:\/\/[^\s<>"]*[^\s<>".,;:!?)])/gi)
    .map((part) => {
      if (isUrl(part)) return cardLink({ label: part, href: part });
      const word = /^\[(.+)\]$/.exec(part)?.[1].toLowerCase().trim() ?? "";
      const value = words[word];
      if (value === undefined) return esc(part);
      return LINKS[word] && isUrl(value)
        ? cardLink({ label: LINKS[word], href: value })
        : esc(value);
    })
    .join("");
}

function inner(
  body: string,
  words: Record<string, string>,
  when: ReturnType<typeof whenCard>,
) {
  const out: string[] = [];
  let text: string[] = [];
  let rows: CardRow[] = [];
  const flush = () => {
    if (text.length) out.push(cardText(text.join("<br>")));
    if (rows.length) out.push(cardRows(rows));
    text = [];
    rows = [];
  };
  const add = (html: string) => {
    flush();
    out.push(html);
  };
  const say = (html: string) => {
    if (rows.length) flush();
    text.push(html);
  };

  for (const block of body.trim().split(/\n[ \t]*\n\s*/)) {
    const lines = block.split("\n").map((line) => line.trim());
    if (/^\[sender\]$/i.test(lines[0])) {
      add(
        cardSender(words.sender, fillWords(lines.slice(1).join("\n"), words)),
      );
      continue;
    }
    for (const line of lines) {
      const [, before = "", found = ""] =
        /^(?:(.*[^\s:])\s*:)?\s*\[([a-z ]+)\]\.?$/i.exec(line) ?? [];
      const word = found.toLowerCase().trim();
      const value = words[word];
      if (word === "when" && when) add(cardWhen(when));
      else if (word === "change link" && before && isUrl(value)) {
        // "Need another time? Change it: [change link]" links "Change it".
        const at = before.search(/[^.?!]+$/);
        say(
          `${inline(before.slice(0, at), words)} ${cardLink({ label: fillWords(before.slice(at).trim(), words), href: value })}`.trim(),
        );
      } else if ((word === "link" || word === "meet link") && isUrl(value)) {
        if (word === "link" && before) say(inline(`${before}:`, words));
        add(cardButton({ label: LINKS[word], href: value }));
      } else if (value && before && before.length <= 40 && !/\[/.test(before)) {
        if (text.length) flush();
        rows.push({ label: before, value });
      } else say(inline(line, words));
    }
    flush();
  }
  return out.join("\n");
}

// The line mail apps show next to the subject.
function opening(body: string, words: Record<string, string>) {
  const blocks = body.trim().split(/\n[ \t]*\n\s*/);
  const first =
    blocks.find((block) => !/^(hi|hello|dear|salam)\b/i.test(block)) ?? "";
  return fillWords(first.replace(/\[(meet |change )?link\]/gi, ""), words)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
}

export function hiringEmail(
  { subject, heading, body }: EmailText,
  booking: EmailBooking,
  { link, origin }: { link: string; origin: string },
) {
  const { startsAt, timezone } = booking;
  const when = whenCard(booking);
  const words = {
    "first name": firstName(booking.candidateName),
    role: booking.role,
    interviewer: booking.interviewerName,
    length: `${booking.durationMinutes} minute`,
    link,
    when: whenText(booking),
    day: startsAt ? formatShortDay(startsAt, timezone) : "",
    time: startsAt ? formatTime(startsAt, timezone) : "",
    "meet link": booking.meetUrl ?? "the link is in your calendar invite",
    "change link": isUrl(link) ? link : "reply to this email",
    sender: booking.senderName || NO_SENDER,
  };
  return {
    subject: fillWords(subject, words),
    body: fillWords(body, words),
    html: emailCard({
      origin: origin || null,
      preheader:
        when && /\[when\]/i.test(body)
          ? `${when.day}, ${when.time}. ${when.zone}.`
          : opening(body, words),
      eyebrow: "Hiring",
      heading: fillWords(heading, words),
      inner: inner(body, words, when),
    }),
  };
}
