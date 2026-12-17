import type { JSONContent } from "@tiptap/core";

const WRAP: [string, string][] = [
  ["bold", "*"],
  ["italic", "_"],
  ["strike", "~"],
];

type Run = { text: string; wrap: string[]; href?: string; code?: boolean };

const bare = (link: string) =>
  link
    .replace(/^(https?:\/\/|mailto:|tel:)/i, "")
    .replace(/^www\./i, "")
    .replace(/\/$/, "")
    .toLowerCase();

function wrapped(text: string, open: string, close = open) {
  const [, lead, body, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!;
  return body ? `${lead}${open}${body}${close}${tail}` : text;
}

function runText(run: Run) {
  if (run.code) return wrapped(run.text, "`");
  let text = run.text;
  for (const mark of [...run.wrap].reverse()) text = wrapped(text, mark);
  if (run.href && bare(run.text.trim()) !== bare(run.href)) {
    const [, body, tail] = /^([\s\S]*?)(\s*)$/.exec(text)!;
    text = `${body} (${run.href})${tail}`;
  }
  return text;
}

function inlineText(nodes: JSONContent[] = []) {
  const runs: Run[] = [];
  let out = "";
  const flush = () => {
    out += runs.map(runText).join("");
    runs.length = 0;
  };
  for (const node of nodes) {
    if (node.type === "hardBreak") {
      flush();
      out += "\n";
      continue;
    }
    if (node.type !== "text" || !node.text) continue;
    const marks = node.marks ?? [];
    const has = (type: string) => marks.some((mark) => mark.type === type);
    const code = has("code");
    const wrap = code
      ? []
      : WRAP.filter(([type]) => has(type)).map(([, w]) => w);
    const href = marks.find((mark) => mark.type === "link")?.attrs?.href as
      string | undefined;
    const last = runs.at(-1);
    if (
      last &&
      !last.code &&
      !code &&
      last.href === href &&
      last.wrap.join() === wrap.join()
    ) {
      last.text += node.text;
      continue;
    }
    runs.push({ text: node.text, wrap, href, code });
  }
  flush();
  return out;
}

function listItem(item: JSONContent, marker: string, depth: number) {
  const indent = "  ".repeat(depth);
  const [first, ...rest] = item.content ?? [];
  const lead = first ? blockText(first, depth + 1).trimStart() : "";
  let text = `${indent}${marker}${lead}`.replace(
    /\n/g,
    `\n${indent}${" ".repeat(marker.length)}`,
  );
  for (const child of rest) {
    const part = blockText(child, depth + 1);
    text += `\n${child.type?.endsWith("List") ? part : `${indent}  ${part}`}`;
  }
  return text;
}

function blockText(node: JSONContent, depth = 0): string {
  const children = node.content ?? [];
  switch (node.type) {
    case "paragraph":
      return inlineText(children);
    case "heading": {
      const text = inlineText(children);
      return text.includes("*") ? text : wrapped(text, "*");
    }
    case "bulletList":
      return children.map((item) => listItem(item, "- ", depth)).join("\n");
    case "orderedList": {
      const start = Number(node.attrs?.start ?? 1) || 1;
      return children
        .map((item, index) => listItem(item, `${start + index}. `, depth))
        .join("\n");
    }
    case "taskList":
      return children
        .map((item) => listItem(item, item.attrs?.checked ? "☑ " : "☐ ", depth))
        .join("\n");
    case "blockquote":
      return children
        .map((child) => blockText(child, depth))
        .join("\n")
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n");
    case "codeBlock":
      return `\`\`\`\n${children.map((child) => child.text ?? "").join("")}\n\`\`\``;
    case "horizontalRule":
      return "---";
    case "attachment":
      return node.attrs?.name ? `📎 ${node.attrs.name}` : "";
    default:
      return children.length ? docText(children) : (node.text ?? "");
  }
}

export function docText(nodes: JSONContent[]) {
  const blocks: JSONContent[] = [];
  let inline: JSONContent[] = [];
  for (const node of nodes) {
    if (node.type === "text" || node.type === "hardBreak") {
      inline.push(node);
      continue;
    }
    if (inline.length) blocks.push({ type: "paragraph", content: inline });
    inline = [];
    blocks.push(node);
  }
  if (inline.length) blocks.push({ type: "paragraph", content: inline });

  return blocks
    .map((block) => blockText(block))
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
