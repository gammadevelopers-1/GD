import type { JSONContent } from "@tiptap/core";

// Lines LinkedIn adds to a copied chat for screen readers.
const SENT = /\bsent the following messages? at \d{1,2}:\d{2}\s?[AP]M\s*$/iu;
const PROFILE = /^View .{1,80}['’]s? profile$/u;
const DAY =
  /^(Today|Yesterday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}(?:, \d{4})?)(?=\p{Lu})/u;

const isBreak = (node: JSONContent) => node.type === "hardBreak";

function lineText(node: JSONContent): string {
  return (node.content ?? [])
    .map((child) =>
      child.type === "text" ? (child.text ?? "") : isBreak(child) ? "\n" : "",
    )
    .join("")
    .trim();
}

function isChatLine(node: JSONContent) {
  if (node.type !== "paragraph") return false;
  const text = lineText(node);
  return SENT.test(text) || PROFILE.test(text);
}

export function looksLikeChat(nodes: JSONContent[]): boolean {
  return nodes.some(
    (node) => isChatLine(node) || looksLikeChat(node.content ?? []),
  );
}

// "Friday" from "**Friday**Haris Zahid sent the following message at 6:53 PM".
function chatDay(node: JSONContent): string | null {
  const content = node.content ?? [];
  let bold = "";
  for (const child of content) {
    if (child.type !== "text" || !child.marks?.some((m) => m.type === "bold"))
      break;
    bold += child.text ?? "";
  }
  if (bold.trim() && !SENT.test(bold)) return bold.trim();
  return DAY.exec(lineText(node))?.[1] ?? null;
}

const blank = (content: JSONContent[]) =>
  content.every((child) =>
    child.type === "text" ? !child.text?.trim() : isBreak(child),
  );

function trimEdges(content: JSONContent[]) {
  const out = [...content];
  const edge = (node?: JSONContent) =>
    !!node && (isBreak(node) || (node.type === "text" && !node.text?.trim()));
  while (edge(out[0])) out.shift();
  while (edge(out.at(-1))) out.pop();
  return out;
}

// Two or more line breaks in a row start a new paragraph.
function splitBreaks(node: JSONContent): JSONContent[] {
  const parts: JSONContent[][] = [[]];
  const content = node.content ?? [];
  for (let at = 0; at < content.length; at++) {
    if (isBreak(content[at]) && isBreak(content[at + 1] ?? {})) {
      while (isBreak(content[at + 1] ?? {})) at++;
      parts.push([]);
      continue;
    }
    parts[parts.length - 1].push(content[at]);
  }
  return parts
    .map(trimEdges)
    .filter((part) => !blank(part))
    .map((part) => ({ ...node, content: part }));
}

function tidyParagraph(node: JSONContent, chat: boolean): JSONContent[] {
  if (chat && isChatLine(node)) {
    const day = SENT.test(lineText(node)) ? chatDay(node) : null;
    return day
      ? [
          {
            type: "heading",
            attrs: { level: 3 },
            content: [{ type: "text", text: day }],
          },
        ]
      : [];
  }
  return splitBreaks(node);
}

function tidyList(list: JSONContent, chat: boolean): JSONContent[] {
  const out: JSONContent[] = [];
  let items: JSONContent[] = [];
  const flush = () => {
    if (items.length) out.push({ ...list, content: items });
    items = [];
  };
  for (const item of list.content ?? []) {
    const own = item.content ?? [];
    const content = tidyBlocks(own, chat);
    if (!content.length) continue;
    // A LinkedIn message is not a real list item, so its lines come out of the list.
    if ((chat && own.some(isChatLine)) || content[0]?.type !== "paragraph") {
      flush();
      out.push(...content);
      continue;
    }
    items.push({ ...item, content });
  }
  flush();
  return out;
}

function tidyBlock(node: JSONContent, chat: boolean): JSONContent[] {
  switch (node.type) {
    case "paragraph":
      return tidyParagraph(node, chat);
    case "heading": {
      const content = trimEdges(node.content ?? []);
      return blank(content) ? [] : [{ ...node, content }];
    }
    case "bulletList":
    case "orderedList":
    case "taskList":
      return tidyList(node, chat);
    case "blockquote": {
      const content = tidyBlocks(node.content ?? [], chat);
      return content.length ? [{ ...node, content }] : [];
    }
    default:
      return [node];
  }
}

function tidyBlocks(nodes: JSONContent[], chat: boolean): JSONContent[] {
  return nodes.flatMap((node) => tidyBlock(node, chat));
}

// Drops empty lines and bullets, splits paragraphs at blank lines, and turns a
// pasted LinkedIn chat into plain lines with the day as a small heading.
export function tidyNodes(nodes: JSONContent[]): JSONContent[] {
  return tidyBlocks(nodes, looksLikeChat(nodes));
}
