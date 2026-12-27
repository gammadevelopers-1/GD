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
  | "result"
  | "no_show"
  | "done"
  | "plan"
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
  | "nextStep"
  | "flag"
  | "misses"
>;

const step = (
  line: string,
  main: NextAction | null = null,
  other: NextAction | null = null,
  late = false,
): NextStep => ({ line, late, main, other });

export function nextStep(
  lead: Lead,
  call: {
    when: string;
    ended: boolean;
    link: boolean;
    canFill?: boolean;
    host?: string | null;
  } | null,
  today: string,
  maxMessages: number,
): NextStep {
  if (call?.ended)
    return call.canFill
      ? step("How did the meeting go?", "result", "no_show", true)
      : step(
          `Waiting for ${call.host || "the host"} to say how it went`,
          null,
          "no_show",
        );
  if (call)
    return call.link
      ? step(`Meeting ${call.when}`, "join", "meeting")
      : step(`Meeting ${call.when}`, "meeting");
  if (lead.flag === "no_show")
    return step(
      (lead.misses ?? 1) > 1
        ? `They missed ${lead.misses} meetings, ask for a new time`
        : "They did not show up, ask for a new time",
      "rebook",
      "link",
      true,
    );

  const base = stageStep(lead, today, maxMessages);
  const planned = lead.nextStep;
  // A LinkedIn message that is due sooner still comes first.
  if (
    planned?.dueOn &&
    !(lead.nextMessageOn && lead.nextMessageOn < planned.dueOn)
  )
    return step(
      [planned.title, planned.owner, dueLabel(planned.dueOn, today)]
        .filter(Boolean)
        .join(", "),
      "done",
      base.main === "plan" ? base.other : base.main,
      planned.dueOn < today,
    );
  return base;
}

function stageStep(lead: Lead, today: string, maxMessages: number): NextStep {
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
      return step("They replied, book a meeting", "book", "plan");
    case "meeting_booked":
      return step("Book a time, or link the booking", "book", "link");
    case "meeting_done":
      return step("No next step yet", "plan", "proposal_sent", true);
    case "proposal_sent":
      return step("No next step yet", "plan", "won", true);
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
