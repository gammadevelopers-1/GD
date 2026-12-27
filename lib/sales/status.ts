import type { Tone } from "@/lib/admin-ui";
import { addDays, dayKey, formatDateKey } from "@/lib/booking/schedule";
import type { LeadCard, Step, StepKind } from "@/lib/sales/types";

export const STEP_LABEL: Record<StepKind, string> = {
  task: "Action item",
  follow_up: "Follow up",
  send: "To send",
  rebook: "New time",
  check_in: "Check in",
  reminder: "Reminder",
};

export type LeadStatus = { label: string; tone: Tone; overdue: boolean };

export function shortDay(date: string) {
  return formatDateKey(date, { day: "numeric", month: "short" });
}

export const isFollowUp = (step: Step) => step.kind === "follow_up";

export const followTitle = (step: Step) => `Follow up ${step.number ?? 1}`;

export function stepLine(step: Step) {
  const line = `${step.name || "No name"}: ${step.title}`;
  return step.parent ? `${line} (${step.parent})` : line;
}

export function weekdayDate(date: string) {
  return formatDateKey(date, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export function dueLabel(date: string, today: string) {
  if (date === today) return "today";
  if (date === addDays(today, 1)) return "tomorrow";
  if (date === addDays(today, -1)) return "yesterday";
  return shortDay(date);
}

export function untilLabel(startsAt: string, now: number, timezone: string) {
  const minutes = Math.ceil((new Date(startsAt).getTime() - now) / 60_000);
  if (minutes <= 0) return "Now";
  if (minutes < 60)
    return `In ${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  const today = dayKey(now, timezone);
  const day = dayKey(startsAt, timezone);
  if (day === addDays(today, 1)) return "Tomorrow";
  if (day === today) {
    const hours = Math.round(minutes / 60);
    return `In ${hours} ${hours === 1 ? "hour" : "hours"}`;
  }
  const days = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  return `In ${days} days`;
}

export const missLabel = (misses = 1) =>
  misses > 1 ? `No show x${misses}` : "No show";

const status = (
  label: string,
  tone: Tone = "muted",
  overdue = false,
): LeadStatus => ({ label, tone, overdue });

export function leadStatus(
  lead: LeadCard,
  today: string,
  now: number,
): LeadStatus | null {
  if (lead.meeting && new Date(lead.meeting.endsAt).getTime() <= now)
    return status("Meeting ended", "danger", true);
  if (lead.nextStepOn && lead.nextStepOn < today)
    return status(`Overdue since ${shortDay(lead.nextStepOn)}`, "danger", true);
  if (lead.meeting) return status("Meeting booked", "info");
  if (lead.nextMessageOn) {
    const label = `Msg ${lead.messageNumber + 1} due ${dueLabel(lead.nextMessageOn, today)}`;
    if (lead.nextMessageOn < today) return status(label, "danger", true);
    return status(label, lead.nextMessageOn === today ? "warning" : "muted");
  }
  if (lead.nextStepOn)
    return status(
      `${STEP_LABEL[lead.nextStepKind ?? "task"]} due ${dueLabel(lead.nextStepOn, today)}`,
      lead.nextStepOn === today ? "warning" : "muted",
    );

  if (lead.stage === "messaged" && lead.messageNumber)
    return status(`Msg ${lead.messageNumber} sent`);
  if (lead.stage === "replied") return status("Follow up", "warning");
  if (lead.stage === "request_sent" && lead.requestSentOn)
    return status(`Sent ${shortDay(lead.requestSentOn)}`);
  if (lead.stage === "connected") return status("Send message 1", "warning");
  if (lead.stage === "nurture" && lead.revisitOn)
    return status(`Back on ${shortDay(lead.revisitOn)}`);
  if (lead.stage === "won" && lead.wonValue)
    return status(money(lead.wonValue, lead.wonCurrency), "ok");
  return null;
}

export function money(value: number, currency: string | null) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency ?? "USD",
    maximumFractionDigits: 0,
  }).format(value);
}
