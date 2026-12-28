import type { Block } from "@/lib/projects/blocks";
import {
  EMPTY_DOC,
  IdeaDocError,
  parseIdeaDoc,
  type IdeaDoc,
  type IdeaNode,
} from "@/lib/projects/idea-doc";
import { isUuid } from "@/lib/projects/validation";
import {
  roleText,
  TEMPERATURE_LABEL,
  type RoleKind,
  type Temperature,
} from "@/lib/sales/stages";
import type { SalesFile } from "@/lib/sales/types";

export type Doc = IdeaDoc;

const DOC_MAX = 300_000;

export function isSalesPath(path: string) {
  const [person, name, ...rest] = path.split("/");
  return (
    !rest.length &&
    isUuid(person ?? "") &&
    Boolean(name) &&
    !path.includes("..") &&
    path.length <= 400
  );
}

const READ = { attachmentPath: isSalesPath, secrets: false } as const;

const text = (value: string, marks?: IdeaNode["marks"]): IdeaNode =>
  marks ? { type: "text", text: value, marks } : { type: "text", text: value };

function inline(value: string): IdeaNode[] {
  return value
    .split(/(\*\*[^*]+\*\*)/)
    .filter(Boolean)
    .map((part) =>
      part.length > 4 && part.startsWith("**") && part.endsWith("**")
        ? text(part.slice(2, -2), [{ type: "bold" }])
        : text(part),
    );
}

function lines(value: string): IdeaNode[] {
  const out: IdeaNode[] = [];
  value.split("\n").forEach((line, index) => {
    if (index) out.push({ type: "hardBreak" });
    out.push(...inline(line));
  });
  return out;
}

const paragraph = (content: IdeaNode[]): IdeaNode =>
  content.length ? { type: "paragraph", content } : { type: "paragraph" };

const heading = (value: string): IdeaNode => ({
  type: "heading",
  attrs: { level: 3 },
  content: [text(value)],
});

const paragraphs = (value: string) =>
  value
    .replace(/\r\n/g, "\n")
    .trim()
    .split(/\n{2,}/)
    .map((chunk) => paragraph(lines(chunk)));

function fromBlocks(blocks: Block[]): Doc {
  return {
    type: "doc",
    content: blocks.flatMap((block): IdeaNode[] => {
      if (block.type === "heading") return [heading(block.text)];
      if (block.type === "text")
        return block.text.trim() ? paragraphs(block.text) : [];
      if (block.type === "bullet")
        return [
          {
            type: "bulletList",
            content: block.items.map((item) => ({
              type: "listItem",
              content: [paragraph(inline(item))],
            })),
          },
        ];
      if (block.type === "divider") return [{ type: "horizontalRule" }];
      return [];
    }),
  };
}

export function readDoc(raw: unknown): Doc {
  if (Array.isArray(raw)) return fromBlocks(raw as Block[]);
  try {
    return parseIdeaDoc(raw, READ);
  } catch {
    return EMPTY_DOC;
  }
}

const LONG = {
  ...READ,
  maxNodes: 40_000,
  maxChars: 1_500_000,
} as const;

export function checkDoc(raw: unknown, long = false): Doc | string {
  try {
    const doc = parseIdeaDoc(raw, long ? LONG : READ);
    if (JSON.stringify(doc).length > (long ? 3_000_000 : DOC_MAX))
      return "This is too long to save. Put the long parts in a file.";
    return doc;
  } catch (error) {
    return error instanceof IdeaDocError
      ? "This is too long to save. Put the long parts in a file."
      : "This could not be saved.";
  }
}

// The same, from the text the editor sends.
export function checkDocText(text: string): Doc | string {
  try {
    return checkDoc(JSON.parse(text));
  } catch {
    return "This could not be saved.";
  }
}

export function readLongDoc(raw: unknown): Doc {
  try {
    return parseIdeaDoc(raw, LONG);
  } catch {
    return EMPTY_DOC;
  }
}

function inner(node: IdeaNode): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  if (node.type === "attachment")
    return `[File: ${String(node.attrs?.name ?? "file")}]`;
  return (node.content ?? []).map(inner).join("");
}

function block(node: IdeaNode, depth = 0): string {
  if (node.type === "heading") return inner(node).toUpperCase();
  if (node.type === "horizontalRule") return "---";
  if (node.type === "blockquote")
    return (node.content ?? [])
      .map((child) => `> ${block(child, depth)}`)
      .join("\n");
  if (
    node.type === "bulletList" ||
    node.type === "orderedList" ||
    node.type === "taskList"
  )
    return (node.content ?? [])
      .map((item, index) => {
        const mark =
          node.type === "orderedList"
            ? `${index + 1}.`
            : node.type === "taskList"
              ? item.attrs?.checked
                ? "[x]"
                : "[ ]"
              : "-";
        const [first = "", ...rest] = (item.content ?? []).map((child) =>
          block(child, depth + 1),
        );
        return [`${"  ".repeat(depth)}${mark} ${first}`, ...rest].join("\n");
      })
      .join("\n");
  return inner(node);
}

export const docText = (doc: Doc) =>
  doc.content
    .map((node) => block(node))
    .filter((part) => part.trim())
    .join("\n\n");

export const docIsEmpty = (doc: Doc | null | undefined) =>
  !doc || !docText(doc).trim();

export function seedNotes(
  person: { replySummary: string; callPrep?: string },
  files: SalesFile[] = [],
): Doc {
  const content: IdeaNode[] = [];
  if (person.replySummary.trim())
    content.push(
      heading("LinkedIn conversation"),
      ...paragraphs(person.replySummary),
    );
  if (person.callPrep?.trim())
    content.push(heading("Before the meeting"), ...paragraphs(person.callPrep));
  for (const file of files) {
    if (file.meetingId) continue;
    if (file.path && isSalesPath(file.path))
      content.push({
        type: "attachment",
        attrs: {
          path: file.path,
          name: file.name,
          mime: file.mimeType ?? "",
          size: file.sizeBytes ?? 0,
        },
      });
    else if (file.url)
      content.push(
        paragraph([
          text(file.name || file.url, [
            { type: "link", attrs: { href: file.url } },
          ]),
        ]),
      );
  }
  return { type: "doc", content };
}

export function notesOf(
  raw: unknown,
  person: { replySummary: string; callPrep?: string },
  files: SalesFile[] = [],
): Doc {
  const doc = readDoc(raw);
  return doc.content.length ? doc : seedNotes(person, files);
}

export function briefTemplate(
  person: {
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
  },
  notes: Doc,
): Doc {
  const role = roleText(person);
  const facts: [string, string | null | undefined, boolean?][] = [
    ["Lead", person.temperature ? TEMPERATURE_LABEL[person.temperature] : ""],
    ["Name and role", [person.fullName, role].filter(Boolean).join(", ")],
    ["Location", person.location],
    ["Company", person.company],
    ["Website", person.companyWebsite, true],
    ["LinkedIn", person.linkedinUrl, true],
    ["Company LinkedIn", person.companyLinkedinUrl, true],
    ["Booked on", person.profile],
  ];
  const line: IdeaNode[] = [];
  for (const [label, value, link] of facts) {
    const clean = value?.trim() ?? "";
    if (!clean && link) continue;
    if (line.length) line.push({ type: "hardBreak" });
    line.push(text(`${label}: `, [{ type: "bold" }]));
    if (clean)
      line.push(
        link && /^https?:\/\//i.test(clean)
          ? text(clean, [{ type: "link", attrs: { href: clean } }])
          : text(clean),
      );
  }
  return { type: "doc", content: [paragraph(line), ...notes.content] };
}
