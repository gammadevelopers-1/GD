import type { Tone } from "@/lib/admin-ui";

export const STAGES = [
  "sourced",
  "request_sent",
  "connected",
  "messaged",
  "replied",
  "meeting_booked",
  "reschedule",
  "meeting_done",
  "proposal_sent",
  "won",
  "lost",
  "nurture",
  "dormant",
] as const;

export type Stage = (typeof STAGES)[number];

export const FUNNEL_STAGES = STAGES.filter(
  (stage) => stage !== "reschedule",
).slice(0, 9);

export const STAGE_LABEL: Record<Stage, string> = {
  sourced: "Sourced",
  request_sent: "Request sent",
  connected: "Connected",
  messaged: "Messaged",
  replied: "Replied",
  meeting_booked: "Meeting",
  reschedule: "Reschedule meeting",
  meeting_done: "Meeting done",
  proposal_sent: "Proposal sent",
  won: "Won",
  lost: "Lost",
  nurture: "Nurture",
  dormant: "Dormant",
};

export function isStage(value: unknown): value is Stage {
  return (STAGES as readonly unknown[]).includes(value);
}

export function stageRank(stage: Stage) {
  const rung = stage === "reschedule" ? "meeting_booked" : stage;
  return (FUNNEL_STAGES as readonly Stage[]).indexOf(rung) + 1;
}

export const TEMPERATURES = ["cold", "warm", "hot"] as const;
export type Temperature = (typeof TEMPERATURES)[number];

export const TEMPERATURE_LABEL: Record<Temperature, string> = {
  cold: "Cold",
  warm: "Warm",
  hot: "Hot",
};

export const TEMPERATURE_TONE: Record<Temperature, Tone> = {
  cold: "info",
  warm: "warning",
  hot: "danger",
};

export function isTemperature(value: unknown): value is Temperature {
  return (TEMPERATURES as readonly unknown[]).includes(value);
}

export const CURRENCIES = ["USD", "GBP", "EUR", "AED", "SAR", "PKR"] as const;

export const ROLE_KINDS = ["founder", "owner", "other"] as const;
export type RoleKind = (typeof ROLE_KINDS)[number];

export const ROLE_KIND_LABEL: Record<RoleKind, string> = {
  founder: "Founder",
  owner: "Owner",
  other: "Other",
};

export function roleText(person: {
  roleKind: RoleKind | null;
  jobTitle: string;
}) {
  if (person.jobTitle) return person.jobTitle;
  return person.roleKind && person.roleKind !== "other"
    ? ROLE_KIND_LABEL[person.roleKind]
    : "";
}

export function roleAtCompany(person: {
  roleKind: RoleKind | null;
  jobTitle: string;
  company: string;
}) {
  const role = roleText(person);
  if (role && person.company) return `${role} at ${person.company}`;
  return role || person.company;
}
