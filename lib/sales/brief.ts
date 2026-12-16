import type { Block } from "@/lib/projects/blocks";
import {
  roleText,
  TEMPERATURE_LABEL,
  type RoleKind,
  type Temperature,
} from "@/lib/sales/stages";

export type Brief = Block[];

const MAX_BLOCKS = 150;
const TEXT_MAX = 8000;
const HEADING_MAX = 200;
const ITEMS_MAX = 60;
const ITEM_MAX = 2000;

const clean = (value: unknown, max: number) =>
  typeof value === "string" && value.length <= max
    ? value.replace(/\r\n/g, "\n").trimEnd()
    : null;

export function readBrief(raw: unknown): Brief | null {
  if (!Array.isArray(raw) || raw.length > MAX_BLOCKS) return null;
  const blocks: Brief = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const block = item as Record<string, unknown>;
    if (block.type === "divider") {
      blocks.push({ type: "divider" });
    } else if (block.type === "heading") {
      const text = clean(block.text, HEADING_MAX);
      if (text === null) return null;
      blocks.push({ type: "heading", level: block.level === 2 ? 2 : 3, text });
    } else if (block.type === "text") {
      const text = clean(block.text, TEXT_MAX);
      if (text === null) return null;
      blocks.push({ type: "text", text });
    } else if (block.type === "bullet") {
      if (!Array.isArray(block.items) || block.items.length > ITEMS_MAX)
        return null;
      const items = block.items.map((entry) => clean(entry, ITEM_MAX));
      if (items.some((entry) => entry === null)) return null;
      blocks.push({ type: "bullet", items: items as string[] });
    } else return null;
  }
  return blocks;
}

const plain = (text: string) =>
  text.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/[*`]([^*`]+)[*`]/g, "$1");

export function briefText(brief: Brief) {
  return brief
    .map((block) => {
      if (block.type === "heading") return plain(block.text).toUpperCase();
      if (block.type === "text") return plain(block.text);
      if (block.type === "bullet")
        return block.items.map((item) => `- ${plain(item)}`).join("\n");
      if (block.type === "divider") return "---";
      return "";
    })
    .filter((part) => part.trim())
    .join("\n\n");
}

export const briefIsEmpty = (brief: Brief | null | undefined) =>
  !brief?.some((block) =>
    block.type === "divider"
      ? false
      : block.type === "bullet"
        ? block.items.some((item) => item.trim())
        : "text" in block && block.text.trim(),
  );

export function briefTemplate(person: {
  fullName: string;
  jobTitle: string;
  roleKind: RoleKind | null;
  company: string;
  companyWebsite?: string;
  companyLinkedinUrl?: string;
  linkedinUrl: string;
  location: string;
  temperature?: Temperature | null;
  profile?: string | null;
  replySummary: string;
  callPrep?: string;
}): Brief {
  const role = roleText(person);
  const lines: [string, string | null | undefined][] = [
    ["Lead", person.temperature ? TEMPERATURE_LABEL[person.temperature] : ""],
    ["Name and role", [person.fullName, role].filter(Boolean).join(", ")],
    ["Location", person.location],
    [
      "Company",
      [person.company, person.companyWebsite].filter(Boolean).join(", "),
    ],
    ["LinkedIn", person.linkedinUrl],
    ["Company LinkedIn", person.companyLinkedinUrl],
    ["Booked on", person.profile],
  ];
  const brief: Brief = [
    {
      type: "text",
      text: lines
        .map(([label, value]) => `**${label}:** ${value?.trim() ?? ""}`)
        .join("\n"),
    },
    { type: "heading", level: 3, text: "LinkedIn conversation" },
    { type: "text", text: person.replySummary.trim() },
  ];
  if (person.callPrep?.trim())
    brief.push(
      { type: "heading", level: 3, text: "Before the meeting" },
      { type: "text", text: person.callPrep.trim() },
    );
  return brief;
}
