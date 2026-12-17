import type { JSONContent } from "@tiptap/core";

type Mark = NonNullable<JSONContent["marks"]>[number];

const wrapped = (marker: string) => {
  const edge = marker.charAt(0);
  const m = marker.replace(/\*/g, "\\*");
  return new RegExp(
    `(?<![\\p{L}\\p{N}${edge}])${m}(?![\\s${edge}])(.+?)(?<![\\s${edge}])${m}(?![\\p{L}\\p{N}${edge}])`,
    "gu",
  );
};

type Rule = { re: RegExp; mark?: string; kind: "url" | "code" | "mark" };

const RULES: Rule[] = [
  { kind: "url", re: /(?:https?:\/\/|www\.)[^\s<>()[\]]+/giu },
  { kind: "code", re: /`([^`\n]+)`/gu },
  { kind: "mark", mark: "bold", re: wrapped("**") },
  { kind: "mark", mark: "strike", re: wrapped("~~") },
  { kind: "mark", mark: "bold", re: wrapped("*") },
  { kind: "mark", mark: "italic", re: wrapped("_") },
  { kind: "mark", mark: "strike", re: wrapped("~") },
];

const textNode = (text: string, marks: Mark[]): JSONContent =>
  marks.length ? { type: "text", text, marks } : { type: "text", text };

function inline(text: string, marks: Mark[] = []): JSONContent[] {
  const out: JSONContent[] = [];
  let at = 0;
  while (at < text.length) {
    let best: { rule: Rule; match: RegExpExecArray } | null = null;
    for (const rule of RULES) {
      rule.re.lastIndex = at;
      const match = rule.re.exec(text);
      if (match && (!best || match.index < best.match.index)) {
        best = { rule, match };
      }
    }
    if (!best) break;
    const { rule, match } = best;
    if (match.index > at)
      out.push(textNode(text.slice(at, match.index), marks));

    if (rule.kind === "url") {
      const url = match[0].replace(/[.,;:!?'"*_~]+$/, "");
      const href = url.startsWith("www.") ? `https://${url}` : url;
      out.push(textNode(url, [...marks, { type: "link", attrs: { href } }]));
      at = match.index + url.length;
      continue;
    }
    if (rule.kind === "code") {
      out.push(textNode(match[1], [{ type: "code" }]));
    } else {
      out.push(...inline(match[1], [...marks, { type: rule.mark! }]));
    }
    at = match.index + match[0].length;
  }
  if (at < text.length) out.push(textNode(text.slice(at), marks));
  return out;
}

function paragraph(lines: string[]): JSONContent {
  const content = lines.flatMap((line, index) => [
    ...(index ? [{ type: "hardBreak" }] : []),
    ...inline(line),
  ]);
  return content.length
    ? { type: "paragraph", content }
    : { type: "paragraph" };
}

type List = {
  type: "bulletList" | "orderedList" | "taskList";
  start: number;
  items: JSONContent[];
};

function blocksOf(text: string): JSONContent[] {
  const blocks: JSONContent[] = [];
  let lines: string[] = [];
  let quote: string[] = [];
  let list: List | null = null;
  let code: string[] | null = null;

  const endParagraph = () => {
    if (lines.length) blocks.push(paragraph(lines));
    lines = [];
  };
  const endQuote = () => {
    if (quote.length) {
      blocks.push({ type: "blockquote", content: [paragraph(quote)] });
    }
    quote = [];
  };
  const endList = () => {
    if (list) {
      blocks.push({
        type: list.type,
        ...(list.type === "orderedList" && list.start !== 1
          ? { attrs: { start: list.start } }
          : {}),
        content: list.items,
      });
    }
    list = null;
  };

  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (code) {
      if (/^\s*```/.test(raw)) {
        const body = code.join("\n");
        blocks.push({
          type: "codeBlock",
          ...(body ? { content: [{ type: "text", text: body }] } : {}),
        });
        code = null;
      } else {
        code.push(raw);
      }
      continue;
    }

    const line = raw.trimEnd();
    if (/^\s*```/.test(line)) {
      endParagraph();
      endQuote();
      endList();
      code = [];
      continue;
    }
    if (!line.trim()) {
      endParagraph();
      endQuote();
      continue;
    }
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})$/.test(line)) {
      endParagraph();
      endQuote();
      endList();
      blocks.push({ type: "horizontalRule" });
      continue;
    }

    const boxed = /^\s*([☐☑])\s+(.*)$/u.exec(line);
    const bullet = boxed
      ? [line, `[${boxed[1] === "☑" ? "x" : " "}] ${boxed[2]}`]
      : /^\s*[-•*+]\s+(.*)$/u.exec(line);
    const numbered = /^\s*(\d{1,3})[.)]\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      endParagraph();
      endQuote();
      const body = bullet ? bullet[1] : numbered![2];
      const task = bullet ? /^\[( |x|X)\]\s+(.*)$/.exec(body) : null;
      const type = task ? "taskList" : bullet ? "bulletList" : "orderedList";
      if (list && list.type !== type) endList();
      if (!list) {
        list = { type, start: numbered ? Number(numbered[1]) : 1, items: [] };
      }
      list.items.push({
        type: task ? "taskItem" : "listItem",
        ...(task ? { attrs: { checked: task[1] !== " " } } : {}),
        content: [paragraph([task ? task[2] : body])],
      });
      continue;
    }
    endList();

    const quoted = /^\s*>\s?(.*)$/.exec(line);
    if (quoted) {
      endParagraph();
      quote.push(quoted[1]);
      continue;
    }
    endQuote();

    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      endParagraph();
      const content = inline(heading[2]);
      blocks.push({
        type: "heading",
        attrs: { level: heading[1].length + 1 },
        ...(content.length ? { content } : {}),
      });
      continue;
    }
    lines.push(line);
  }

  if (code) {
    blocks.push({
      type: "codeBlock",
      content: [{ type: "text", text: code.join("\n") || " " }],
    });
  }
  endParagraph();
  endQuote();
  endList();
  return blocks;
}

export function pastedContent(text: string): JSONContent[] | null {
  if (!text.trim()) return null;
  if (!/\n/.test(text.trim())) {
    const content = inline(text);
    const plain = content.every((node) => !node.marks?.length);
    const onlyLink =
      content.length === 1 && content[0].marks?.[0]?.type === "link";
    if (plain || onlyLink) return null;
    return content;
  }
  const blocks = blocksOf(text);
  return blocks.length ? blocks : null;
}
