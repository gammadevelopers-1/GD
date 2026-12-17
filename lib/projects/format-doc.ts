import {
  generateHTML,
  generateJSON,
  type Editor,
  type JSONContent,
} from "@tiptap/core";
import type { Node as DocNode } from "@tiptap/pm/model";

import { HIGHLIGHT_COLORS, HIGHLIGHT_YELLOW } from "@/lib/projects/idea-doc";

export type FormatJob = {
  html: string;
  from: number;
  to: number;
  doc: DocNode;
  files: JSONContent[];
  words: string[];
};

export type FormatOutcome = "done" | "changed" | "words" | "files" | "empty";

const FILE_LINE = /^\[\[FILE (\d+)\]\]$/;
const MARKER = /^[ \t]*(?:[-•*+]|\d{1,3}[.)])[ \t]+/gm;
const WORD = /[\p{L}\p{N}\p{M}]+|\p{Extended_Pictographic}/gu;

function plain(node: JSONContent): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  return `${(node.content ?? []).map(plain).join("")}\n`;
}

export function wordsOf(nodes: JSONContent[]) {
  return nodes.map(plain).join("\n").replace(MARKER, "").match(WORD) ?? [];
}

const PALETTE = new Set<string>(HIGHLIGHT_COLORS.map((color) => color.value));

function paint(nodes: JSONContent[]): JSONContent[] {
  return nodes.map((node) => ({
    ...node,
    ...(node.marks
      ? {
          marks: node.marks.map((mark) =>
            mark.type === "highlight" && !PALETTE.has(mark.attrs?.color)
              ? { type: "highlight", attrs: { color: HIGHLIGHT_YELLOW } }
              : mark,
          ),
        }
      : {}),
    ...(node.content ? { content: paint(node.content) } : {}),
  }));
}

function takeFiles(nodes: JSONContent[], files: JSONContent[]): JSONContent[] {
  return nodes.map((node) => {
    if (node.type === "attachment") {
      files.push(node);
      return {
        type: "paragraph",
        content: [{ type: "text", text: `[[FILE ${files.length}]]` }],
      };
    }
    return node.content
      ? { ...node, content: takeFiles(node.content, files) }
      : node;
  });
}

function putFiles(
  nodes: JSONContent[],
  files: JSONContent[],
  used: Set<number>,
): JSONContent[] {
  return nodes.map((node) => {
    const only =
      node.type === "paragraph" && node.content?.length === 1
        ? node.content[0]
        : null;
    const match =
      only?.type === "text" ? FILE_LINE.exec((only.text ?? "").trim()) : null;
    const index = match ? Number(match[1]) - 1 : -1;
    if (files[index] && !used.has(index)) {
      used.add(index);
      return files[index];
    }
    return node.content
      ? { ...node, content: putFiles(node.content, files, used) }
      : node;
  });
}

export function startFormat(editor: Editor): FormatJob | null {
  const { doc, selection } = editor.state;
  let from = 0;
  let to = doc.content.size;
  if (!selection.empty) {
    const start = doc.resolve(selection.from);
    const end = doc.resolve(selection.to);
    from = start.depth ? start.before(1) : selection.from;
    to = end.depth ? end.after(1) : selection.to;
  }
  const nodes = (doc.slice(from, to).content.toJSON() ?? []) as JSONContent[];
  const words = wordsOf(nodes);
  if (!words.length) return null;
  const files: JSONContent[] = [];
  const html = generateHTML(
    { type: "doc", content: takeFiles(nodes, files) },
    editor.extensionManager.extensions,
  );
  return { html, from, to, doc, files, words };
}

export function finishFormat(
  editor: Editor,
  job: FormatJob,
  html: string,
): FormatOutcome {
  if (!editor.state.doc.eq(job.doc)) return "changed";
  const parsed = generateJSON(
    html,
    editor.extensionManager.extensions,
  ) as JSONContent;
  const used = new Set<number>();
  const nodes = putFiles(paint(parsed.content ?? []), job.files, used);
  if (!nodes.length) return "empty";
  if (used.size !== job.files.length) return "files";
  const words = wordsOf(nodes);
  if (
    words.length !== job.words.length ||
    words.some((word, index) => word !== job.words[index])
  )
    return "words";
  editor
    .chain()
    .insertContentAt({ from: job.from, to: job.to }, nodes, {
      updateSelection: false,
    })
    .run();
  return "done";
}
