import type { JSONContent } from "@tiptap/core";

import { HIGHLIGHT_YELLOW } from "@/lib/projects/idea-doc";
import type { BlockType, FormatPlan, MarkType } from "@/lib/sales/format-rules";

type Kind = BlockType | "fixed";
type Mark = NonNullable<JSONContent["marks"]>[number];

export type FormatLine = {
  kind: Kind;
  // Lines with the same group were one paragraph, heading or list item.
  group: number;
  inline: JSONContent[];
  depth: number;
  checked: boolean;
  align?: string;
  // Files, code blocks and dividers are kept exactly as they are.
  node?: JSONContent;
};

const LISTS = {
  bulletList: "bullet",
  orderedList: "number",
  taskList: "task",
} as const;
const LIST_NODE = {
  bullet: "bulletList",
  number: "orderedList",
  task: "taskList",
} as const;
const FIXED_TAG: Record<string, string> = {
  attachment: "file",
  codeBlock: "code",
  horizontalRule: "divider",
};
const MARKER = /^[ \t]*(?:[-•*+]|\d{1,3}[.)])[ \t]+/gm;
const WORD = /[\p{L}\p{N}\p{M}]+|\p{Extended_Pictographic}/gu;

const isList = (kind: Kind): kind is "bullet" | "number" | "task" =>
  kind === "bullet" || kind === "number" || kind === "task";
const isHeading = (kind: Kind): kind is "h2" | "h3" | "h4" =>
  kind === "h2" || kind === "h3" || kind === "h4";

const textOf = (inline: JSONContent[]) =>
  inline
    .map((node) => (node.type === "text" ? (node.text ?? "") : ""))
    .join("");

function plain(node: JSONContent): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  return `${(node.content ?? []).map(plain).join("")}\n`;
}

export function wordsOf(nodes: JSONContent[]) {
  return nodes.map(plain).join("\n").replace(MARKER, "").match(WORD) ?? [];
}

type Place = { kind?: Kind; depth: number; checked: boolean };

export function toLines(nodes: JSONContent[]): FormatLine[] {
  const lines: FormatLine[] = [];
  let group = 0;

  const addLines = (node: JSONContent, kind: Kind, place: Place) => {
    group += 1;
    let inline: JSONContent[] = [];
    const push = () => {
      if (textOf(inline).trim() || inline.some((n) => n.type !== "text"))
        lines.push({
          kind,
          group,
          inline,
          depth: place.depth,
          checked: place.checked,
          align: node.attrs?.textAlign ?? undefined,
        });
      inline = [];
    };
    for (const child of node.content ?? []) {
      if (child.type === "hardBreak") push();
      else inline.push(child);
    }
    push();
  };

  const walk = (list: JSONContent[], place: Place) => {
    for (const node of list) {
      const type = node.type ?? "";
      if (type === "paragraph") addLines(node, place.kind ?? "p", place);
      else if (type === "heading") {
        const level = Math.min(4, Math.max(2, Number(node.attrs?.level) || 2));
        addLines(node, `h${level}` as Kind, place);
      } else if (type in LISTS) {
        const kind = LISTS[type as keyof typeof LISTS];
        const depth = place.kind && isList(place.kind) ? place.depth + 1 : 0;
        for (const item of node.content ?? [])
          walk(item.content ?? [], {
            kind,
            depth,
            checked: Boolean(item.attrs?.checked),
          });
      } else if (type === "blockquote") {
        walk(node.content ?? [], { kind: "quote", depth: 0, checked: false });
      } else {
        group += 1;
        lines.push({
          kind: "fixed",
          group,
          inline: [],
          depth: 0,
          checked: false,
          node,
        });
      }
    }
  };

  walk(nodes, { depth: 0, checked: false });
  return lines;
}

// What the model reads: one tagged line per line of the notes, no links.
export function linesForModel(lines: FormatLine[]): string[] {
  return lines.map((line, index) => {
    if (line.kind === "fixed") {
      const tag = FIXED_TAG[line.node?.type ?? ""] ?? "block";
      const name = line.node?.attrs?.name;
      return `[${tag}]${typeof name === "string" ? ` ${name}` : ""}`;
    }
    const more = lines[index - 1]?.group === line.group ? "+" : "";
    const deeper = line.depth ? String(line.depth + 1) : "";
    return `[${line.kind}${deeper}${more}] ${textOf(line.inline).replace(/\s+/g, " ").trim()}`;
  });
}

function markOf(type: MarkType): Mark {
  return type === "highlight"
    ? { type: "highlight", attrs: { color: HIGHLIGHT_YELLOW } }
    : { type };
}

function addMark(inline: JSONContent[], needle: string, mark: Mark) {
  const text = inline
    .map((node) => (node.type === "text" ? (node.text ?? "") : "\uFFFC"))
    .join("");
  const start = text.indexOf(needle);
  if (start < 0) return inline;
  const end = start + needle.length;
  const out: JSONContent[] = [];
  let at = 0;
  for (const node of inline) {
    const value = node.type === "text" ? (node.text ?? "") : "\uFFFC";
    const from = at;
    at += value.length;
    if (node.type !== "text" || at <= start || from >= end) {
      out.push(node);
      continue;
    }
    const cut = [Math.max(start, from) - from, Math.min(end, at) - from];
    const has = node.marks?.some((m) => m.type === mark.type);
    if (cut[0] > 0) out.push({ ...node, text: value.slice(0, cut[0]) });
    out.push({
      ...node,
      text: value.slice(cut[0], cut[1]),
      marks: has ? node.marks : [...(node.marks ?? []), mark],
    });
    if (cut[1] < value.length) out.push({ ...node, text: value.slice(cut[1]) });
  }
  return out;
}

function dropMarker(inline: JSONContent[]) {
  const [first, ...rest] = inline;
  if (first?.type !== "text") return inline;
  const text = (first.text ?? "").replace(/^\s*(?:[-•*+]|\d{1,3}[.)])\s+/, "");
  return text ? [{ ...first, text }, ...rest] : rest;
}

type Piece = {
  kind: Kind;
  lines: FormatLine[];
  depth: number;
  checked: boolean;
  run: string;
};

const joined = (lines: FormatLine[]) =>
  lines.flatMap((line, index) =>
    index ? [{ type: "hardBreak" }, ...line.inline] : line.inline,
  );

const paragraph = (lines: FormatLine[]): JSONContent => ({
  type: "paragraph",
  ...(lines[0].align ? { attrs: { textAlign: lines[0].align } } : {}),
  content: joined(lines),
});

function buildLists(pieces: Piece[]): JSONContent[] {
  const out: JSONContent[] = [];
  const stack: { list: JSONContent; kind: Kind }[] = [];
  for (const piece of pieces) {
    const kind = piece.kind as "bullet" | "number" | "task";
    const depth = Math.min(piece.depth, stack.length);
    while (stack.length > depth + 1) stack.pop();
    if (stack[depth] && stack[depth].kind !== kind) stack.pop();
    if (stack.length === depth) {
      const list: JSONContent = { type: LIST_NODE[kind], content: [] };
      if (depth === 0) out.push(list);
      else stack[depth - 1].list.content?.at(-1)?.content?.push(list);
      stack.push({ list, kind });
    }
    stack[depth].list.content?.push(
      kind === "task"
        ? {
            type: "taskItem",
            attrs: { checked: piece.checked },
            content: [paragraph(piece.lines)],
          }
        : { type: "listItem", content: [paragraph(piece.lines)] },
    );
  }
  return out;
}

// Builds the formatted notes from the lines and the model's plan. The words
// always come from the lines, so the plan can never change them.
export function applyPlan(
  source: FormatLine[],
  plan: FormatPlan,
): JSONContent[] {
  const count = source.length;
  const lines = source.map((line) => ({ ...line }));

  for (const { line, text, mark } of plan.marks) {
    const target = lines[line - 1];
    if (target && target.kind !== "fixed")
      target.inline = addMark(target.inline, text, markOf(mark));
  }

  const blocks = plan.blocks
    .map((block) => ({
      ...block,
      from: Math.max(1, block.from),
      to: Math.min(count, block.to),
    }))
    .filter((block) => block.from <= block.to)
    .sort((a, b) => a.from - b.from);
  const owner: (number | undefined)[] = [];
  blocks.forEach((block, index) => {
    for (let at = block.from - 1; at < block.to; at++)
      if (owner[at] !== undefined) return;
    for (let at = block.from - 1; at < block.to; at++) owner[at] = index;
  });

  const pieces: Piece[] = [];
  let last = "";
  lines.forEach((line, at) => {
    if (line.kind === "fixed") {
      pieces.push({
        kind: "fixed",
        lines: [line],
        depth: 0,
        checked: false,
        run: "",
      });
      last = "";
      return;
    }
    const index = owner[at];
    const block = index === undefined ? null : blocks[index];
    const kind: Kind = block ? block.type : line.kind;
    const key = !block
      ? `g${line.group}`
      : isList(kind) || isHeading(kind)
        ? `b${index}:${at}`
        : kind === "quote"
          ? `b${index}:g${line.group}`
          : `b${index}`;
    if (key === last) {
      pieces[pieces.length - 1].lines.push(line);
      return;
    }
    last = key;
    const fresh = block && isList(kind) && !isList(line.kind);
    pieces.push({
      kind,
      lines: [fresh ? { ...line, inline: dropMarker(line.inline) } : line],
      depth: block && !isList(line.kind) ? 0 : line.depth,
      checked: line.kind === "task" && line.checked,
      run: block ? `b${index}` : `q${line.group}`,
    });
  });

  const out: JSONContent[] = [];
  for (let at = 0; at < pieces.length;) {
    const piece = pieces[at];
    if (piece.kind === "fixed") {
      if (piece.lines[0].node) out.push(piece.lines[0].node);
      at += 1;
    } else if (isHeading(piece.kind)) {
      out.push({
        type: "heading",
        attrs: {
          level: Number(piece.kind.slice(1)),
          ...(piece.lines[0].align ? { textAlign: piece.lines[0].align } : {}),
        },
        content: joined(piece.lines),
      });
      at += 1;
    } else if (piece.kind === "quote") {
      const run: Piece[] = [];
      const block = piece.run.startsWith("b") ? piece.run : null;
      while (
        pieces[at]?.kind === "quote" &&
        (block ? pieces[at].run === block : !pieces[at].run.startsWith("b"))
      )
        run.push(pieces[at++]);
      out.push({
        type: "blockquote",
        content: run.map((p) => paragraph(p.lines)),
      });
    } else if (isList(piece.kind)) {
      const run: Piece[] = [];
      while (pieces[at] && isList(pieces[at].kind)) run.push(pieces[at++]);
      out.push(...buildLists(run));
    } else {
      out.push(paragraph(piece.lines));
      at += 1;
    }
  }
  return out;
}

export type FormatPart = { start: number; end: number };

// Long notes go out in parts that are formatted at the same time. A part only
// ends between two paragraphs, and a heading is a good place to end it.
export function splitParts(
  lines: FormatLine[],
  text: string[],
  most = { lines: 60, chars: 6_000 },
): FormatPart[] {
  const parts: FormatPart[] = [];
  let start = 0;
  let chars = 0;
  for (let at = 1; at < lines.length; at++) {
    chars += text[at - 1].length;
    if (lines[at].group === lines[at - 1].group) continue;
    const count = at - start;
    const full = count >= most.lines || chars + text[at].length > most.chars;
    const nice = isHeading(lines[at].kind) && count >= most.lines * 0.6;
    if (full || nice) {
      parts.push({ start, end: at });
      start = at;
      chars = 0;
    }
  }
  if (lines.length) parts.push({ start, end: lines.length });
  return parts;
}

// Puts the plans of the parts back into one plan for the whole notes.
export function mergePlans(
  parts: FormatPart[],
  plans: (FormatPlan | null)[],
): FormatPlan {
  const merged: FormatPlan = { blocks: [], marks: [] };
  parts.forEach((part, index) => {
    const plan = plans[index];
    if (!plan) return;
    const size = part.end - part.start;
    for (const block of plan.blocks)
      if (block.from >= 1 && block.to <= size)
        merged.blocks.push({
          ...block,
          from: block.from + part.start,
          to: block.to + part.start,
        });
    for (const mark of plan.marks)
      if (mark.line >= 1 && mark.line <= size)
        merged.marks.push({ ...mark, line: mark.line + part.start });
  });
  return merged;
}
