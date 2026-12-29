import type { Tone } from "@/lib/admin-ui";

export type RevisionStatus =
  "draft" | "sent" | "changes" | "approved" | "replaced";

export type SignState = "none" | "signed";

type Numbered = { version: number; round: number };

export type ContractRow = Numbered & {
  id: string;
  title: string;
  status: RevisionStatus;
  signState: SignState;
  movedAt: string;
  sentBy: string | null;
};

export type ApprovalDevice = {
  address?: string;
  browser?: string;
  screen?: string;
  timezone?: string;
  language?: string;
};

export type Revision = Numbered & {
  id: string;
  status: RevisionStatus;
  cameFrom: "team" | "client";
  reason: string;
  createdBy: string;
  createdAt: string;
  savedAt: string;
  sentBy: string | null;
  sentAt: string | null;
  answeredBy: string | null;
  answeredEmail: string | null;
  answeredAt: string | null;
  answerNote: string;
  device: ApprovalDevice | null;
  docHash: string | null;
  signState: SignState;
  signChangedAt: string | null;
  hasSignedFile: boolean;
  hasEvidence: boolean;
};

export type ContractEventKind =
  "sent" | "opened" | "changes" | "approved" | "signed" | "files";

export type ContractEvent = {
  id: number;
  revisionId: string | null;
  kind: ContractEventKind;
  side: "team" | "client" | "system";
  actor: string;
  note: string;
  at: string;
};

export type Contract = {
  id: string;
  title: string;
  projectId: string;
  projectName: string;
  // True for whoever runs the project, false for the client.
  team: boolean;
  revisions: Revision[];
  events: ContractEvent[];
};

export const CONTRACT_NOTE_MAX = 4000;
export const CONTRACT_TITLE_MAX = 160;

export const revisionLabel = ({ version, round }: Numbered) =>
  round ? `V${version} R${round}` : `V${version}`;

export function contractState(
  { status, signState }: { status: RevisionStatus; signState: SignState },
  side: "team" | "client",
): { label: string; tone: Tone } {
  const team = side === "team";
  if (status === "draft") return { label: "Draft", tone: "muted" };
  if (status === "replaced") return { label: "Replaced", tone: "muted" };
  if (status === "sent")
    return team
      ? { label: "Waiting for the client", tone: "info" }
      : { label: "Please review", tone: "warning" };
  if (status === "changes")
    return team
      ? { label: "Changes asked", tone: "warning" }
      : { label: "You asked for changes", tone: "info" };
  if (signState === "signed") return { label: "Signed", tone: "ok" };
  return team
    ? { label: "Approved, not signed", tone: "info" }
    : { label: "Approved", tone: "ok" };
}

// What the client still has to do with it, if anything.
export const waitsForClient = ({ status }: ContractRow) => status === "sent";

// One that was signed outside and never written here has only its files.
export const onlyFiles = (revision: Revision) =>
  revision.status === "approved" && !revision.sentAt;

export const CONTRACT_BUCKET = "app-contract-files";
export const SIGNED_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
];

export const fileName = (title: string, label: string) =>
  `${`${title} ${label}`.replace(/[^\p{L}\p{N} ._-]+/gu, "").trim() || "Contract"}.pdf`;

export const contractTime = (at: string, zone: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: zone,
  }).format(new Date(at));

const BROWSERS: [RegExp, string][] = [
  [/Edg/, "Edge"],
  [/OPR|Opera/, "Opera"],
  [/SamsungBrowser/, "Samsung Internet"],
  [/Firefox|FxiOS/, "Firefox"],
  [/Chrome|CriOS/, "Chrome"],
  [/Safari/, "Safari"],
];
const SYSTEMS: [RegExp, string][] = [
  [/iPhone/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/Mac OS X|Macintosh/, "Mac"],
  [/Linux/, "Linux"],
];

// "Chrome on Windows" from what the browser says about itself.
export function deviceName(agent: string) {
  const find = (list: [RegExp, string][]) =>
    list.find(([sign]) => sign.test(agent))?.[1];
  const [browser, system] = [find(BROWSERS), find(SYSTEMS)];
  return browser && system ? `${browser} on ${system}` : agent;
}
