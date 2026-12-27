import { dueLabel, money, shortDay } from "@/lib/sales/status";
import type { LeadCard } from "@/lib/sales/types";

export type NextAction =
  | "request_sent"
  | "connected"
  | "message"
  | "reply"
  | "book"
  | "rebook"
  | "link"
  | "proposal_sent"
  | "won"
  | "lost"
  | "held"
  | "no_show"
  | "join"
  | "meeting";

export type NextStep = {
  line: string;
  late: boolean;
  main: NextAction | null;
  other: NextAction | null;
};

type Lead = Pick<
  LeadCard,
  | "stage"
  | "requestSentOn"
  | "messageNumber"
  | "nextMessageOn"
  | "wonValue"
  | "wonCurrency"
  | "revisitOn"
>;

const step = (
  line: string,
  main: NextAction | null = null,
  other: NextAction | null = null,
  late = false,
): NextStep => ({ line, late, main, other });

export function nextStep(
  lead: Lead,
  call: { when: string; ended: boolean; link: boolean } | null,
  today: string,
  maxMessages: number,
): NextStep {
  if (call?.ended)
    return step("Was the meeting held?", "held", "no_show", true);
  if (call)
    return call.link
      ? step(`Meeting ${call.when}`, "join", "meeting")
      : step(`Meeting ${call.when}`, "meeting");

  const next = lead.messageNumber + 1;
  switch (lead.stage) {
    case "sourced":
      return step("Send a connection request", "request_sent");
    case "request_sent":
      return step(
        lead.requestSentOn
          ? `Request sent ${shortDay(lead.requestSentOn)}`
          : "Request sent",
        "connected",
      );
    case "connected":
      return step(`Connected, send message ${next}`, "message", "reply");
    case "messaged": {
      if (!lead.nextMessageOn)
        return step(
          `Message ${lead.messageNumber} sent`,
          "reply",
          lead.messageNumber < maxMessages ? "message" : null,
        );
      const due = lead.nextMessageOn <= today;
      const line = `Message ${next} due ${dueLabel(lead.nextMessageOn, today)}`;
      return due
        ? step(line, "message", "reply", lead.nextMessageOn < today)
        : step(line, "reply", "message");
    }
    case "replied":
      return step("They replied, book a meeting", "book");
    case "meeting_booked":
      return step("Book a time, or link the booking", "book", "link");
    case "reschedule":
      return step("The meeting did not happen", "rebook", "link", true);
    case "meeting_done":
      return step("Send the proposal", "proposal_sent", "book");
    case "proposal_sent":
      return step("Waiting for their answer", "won", "lost");
    case "won":
      return step(
        lead.wonValue
          ? `Won, ${money(lead.wonValue, lead.wonCurrency)}`
          : "Won",
      );
    case "lost":
      return step("Lost");
    case "nurture":
      return step(
        lead.revisitOn
          ? `Back on ${shortDay(lead.revisitOn)}`
          : "Come back later",
        null,
        "book",
      );
    case "dormant":
      return step("Dormant");
  }
}
