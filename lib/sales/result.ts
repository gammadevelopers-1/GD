import { isDateKey } from "@/lib/booking/schedule";
import { isUuid } from "@/lib/projects/validation";
import type { Temperature } from "@/lib/sales/stages";

export const DEALS = { client: "Client", partnership: "Partnership" } as const;
export type Deal = keyof typeof DEALS;

export const ASKED = {
  portfolio: "Portfolio",
  brochure: "Brochure",
  pricing: "Pricing",
  details: "Details",
  other: "Other",
} as const;
export type Asked = keyof typeof ASKED;

export const isAsked = (value: unknown): value is Asked =>
  typeof value === "string" && Object.hasOwn(ASKED, value);

export type NextMode = "step" | "nurture" | "lost";

export type NextInput = {
  mode: NextMode;
  id?: string | null;
  title: string;
  ownerId: string;
  dueOn: string;
  reason: string;
};

export type ResultInput = {
  kind: Deal | "";
  discussed: unknown;
  needs: string;
  asked: Asked[];
  askedOther: string;
  sendTo: string;
  videoUrl: string;
  temperature: Temperature | "";
  next: NextInput | null;
};

export function askedText(asked: Asked[], other = "") {
  const words = asked.map((item) =>
    item === "other" ? other.trim() || "other" : ASKED[item].toLowerCase(),
  );
  return words.length > 1
    ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`
    : (words[0] ?? "");
}

// What is missing in the next step, or null when it can be saved.
export function nextProblem(next: NextInput, today: string) {
  if (next.mode === "lost") return null;
  if (next.mode === "nurture")
    return isDateKey(next.dueOn) && next.dueOn > today
      ? null
      : "Pick the date to come back.";
  if (!next.title.trim()) return "Write the next step.";
  if (!isUuid(next.ownerId)) return "Pick who does the next step.";
  if (!isDateKey(next.dueOn)) return "Pick a date for the next step.";
  return next.dueOn < today ? "Pick today or a later date." : null;
}
