import { diffArrays, diffWordsWithSpace } from "diff";

import type { IdeaDoc, IdeaNode } from "@/lib/projects/idea-doc";

export type Line = {
  text: string;
  heading: boolean;
  depth: number;
  // The bullet or number in front.
  mark: string;
  // Bold, links, headings and so on, to notice a change that is not in the words.
  look: string;
};

export type Part = { text: string; changed: boolean };

export type DiffRow = {
  kind: "same" | "restyled" | "removed" | "added";
  line: Omit<Line, "look">;
  parts: Part[];
};

export type Diff = {
  rows: DiffRow[];
  added: number;
  removed: number;
  restyled: number;
};

type Place = { heading: boolean; depth: number; mark: string };

export function docLines(doc: IdeaDoc): Line[] {
  const lines: Line[] = [];

  function textBlock(node: IdeaNode, place: Place) {
    let text = "";
    let looks: unknown[] = [];
    const base = [node.type, node.attrs?.level, node.attrs?.textAlign];
    const push = () => {
      if (text.trim())
        lines.push({
          ...place,
          text: text.replace(/\s+/g, " ").trim(),
          look: JSON.stringify([base, looks]),
        });
      place = { ...place, mark: "" };
      text = "";
      looks = [];
    };
    const inside = (child: IdeaNode) => {
      if (child.type === "hardBreak") return push();
      if (child.type !== "text") return child.content?.forEach(inside);
      const words = child.text ?? "";
      text += words;
      const marks = (child.marks ?? []).filter((mark) => mark.type !== "link");
      if (marks.length) looks.push([words, marks]);
      const href = child.marks?.find((mark) => mark.type === "link")?.attrs
        ?.href;
      if (typeof href === "string" && !words.includes(href))
        text += ` (${href})`;
    };
    if (node.type === "codeBlock")
      for (const part of (node.content ?? [])
        .map((child) => child.text ?? "")
        .join("")
        .split("\n")) {
        text = part;
        push();
      }
    else {
      node.content?.forEach(inside);
      push();
    }
  }

  function walk(node: IdeaNode, depth: number, mark: string) {
    const list =
      node.type === "bulletList" ||
      node.type === "orderedList" ||
      node.type === "taskList";
    if (list) {
      const start = Number(node.attrs?.start ?? 1) || 1;
      node.content?.forEach((item, index) => {
        const sign =
          node.type === "orderedList"
            ? `${start + index}.`
            : node.type === "taskList"
              ? item.attrs?.checked
                ? "[x]"
                : "[ ]"
              : "•";
        item.content?.forEach((child, place) =>
          walk(child, depth + 1, place ? "" : sign),
        );
      });
    } else if (node.type === "blockquote")
      node.content?.forEach((child) => walk(child, depth + 1, ""));
    else if (node.type === "horizontalRule")
      lines.push({ heading: false, depth, mark: "", text: "―――", look: "" });
    else textBlock(node, { heading: node.type === "heading", depth, mark });
  }

  doc.content.forEach((node) => walk(node, 0, ""));
  return lines;
}

const wordsOf = (text: string) =>
  new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);

function alike(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return 0;
  let both = 0;
  for (const word of a) if (b.has(word)) both += 1;
  return (2 * both) / (a.size + b.size);
}

// Finds which old line became which new one, keeping their order.
function pairUp(before: Line[], after: Line[]): [number, number][] {
  if (before.length * after.length > 40_000)
    return before
      .slice(0, after.length)
      .map((_, index) => [index, index] as [number, number]);
  const a = before.map((line) => wordsOf(line.text));
  const b = after.map((line) => wordsOf(line.text));
  const only = before.length === 1 && after.length === 1;
  const like = a.map((left) =>
    b.map((right) => {
      const score = alike(left, right);
      return score >= (only ? 0.2 : 0.4) ? score : 0;
    }),
  );
  const best = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i -= 1)
    for (let j = b.length - 1; j >= 0; j -= 1)
      best[i][j] = Math.max(
        best[i + 1][j],
        best[i][j + 1],
        like[i][j] ? like[i][j] + best[i + 1][j + 1] : 0,
      );
  const pairs: [number, number][] = [];
  let [i, j] = [0, 0];
  while (i < a.length && j < b.length) {
    if (like[i][j] && best[i][j] === like[i][j] + best[i + 1][j + 1])
      pairs.push([i++, j++]);
    else if (best[i][j] === best[i + 1][j]) i += 1;
    else j += 1;
  }
  return pairs;
}

const bare = ({ text, heading, depth, mark }: Line) => ({
  text,
  heading,
  depth,
  mark,
});

const whole = (kind: DiffRow["kind"], line: Line): DiffRow => ({
  kind,
  line: bare(line),
  parts: [{ text: line.text, changed: kind === "removed" || kind === "added" }],
});

function changedPair(before: Line, after: Line): [DiffRow, DiffRow] {
  const parts = diffWordsWithSpace(before.text, after.text);
  const side = (kind: "removed" | "added", line: Line): DiffRow => ({
    kind,
    line: bare(line),
    parts: parts
      .filter((part) => (kind === "removed" ? !part.added : !part.removed))
      .map((part) => ({
        text: part.value,
        changed: Boolean(part.added || part.removed),
      })),
  });
  return [side("removed", before), side("added", after)];
}

function changedRows(before: Line[], after: Line[]) {
  const rows: DiffRow[] = [];
  let [i, j] = [0, 0];
  for (const [a, b] of [
    ...pairUp(before, after),
    [before.length, after.length],
  ]) {
    while (i < a) rows.push(whole("removed", before[i++]));
    while (j < b) rows.push(whole("added", after[j++]));
    if (i < before.length && j < after.length)
      rows.push(...changedPair(before[i++], after[j++]));
  }
  return rows;
}

export function compareDocs(before: IdeaDoc, after: IdeaDoc): Diff {
  const old = docLines(before);
  const now = docLines(after);
  const chunks = diffArrays(old, now, {
    comparator: (a, b) => a.text === b.text && a.heading === b.heading,
  });
  const rows: DiffRow[] = [];
  let [i, j] = [0, 0];
  let gone: Line[] = [];
  let fresh: Line[] = [];
  const settle = () => {
    rows.push(...changedRows(gone, fresh));
    gone = [];
    fresh = [];
  };
  for (const { added, removed, value } of chunks) {
    if (removed) {
      gone.push(...value);
      i += value.length;
    } else if (added) {
      fresh.push(...value);
      j += value.length;
    } else {
      settle();
      for (let step = 0; step < value.length; step += 1) {
        const [was, line] = [old[i++], now[j++]];
        rows.push(whole(was.look === line.look ? "same" : "restyled", line));
      }
    }
  }
  settle();
  const count = (kind: DiffRow["kind"]) =>
    rows.filter((row) => row.kind === kind).length;
  return {
    rows,
    added: count("added"),
    removed: count("removed"),
    restyled: count("restyled"),
  };
}

const AROUND = 2;

export type DiffBlock = { hidden: boolean; rows: DiffRow[] };

// Long parts that did not change are folded, a few lines around a change stay.
export function foldDiff(rows: DiffRow[]): DiffBlock[] {
  const shown = new Set<number>();
  rows.forEach((row, index) => {
    if (row.kind === "same") return;
    for (let near = index - AROUND; near <= index + AROUND; near += 1)
      shown.add(near);
  });
  const blocks: DiffBlock[] = [];
  rows.forEach((row, index) => {
    const hidden = !shown.has(index);
    const last = blocks.at(-1);
    if (last?.hidden === hidden) last.rows.push(row);
    else blocks.push({ hidden, rows: [row] });
  });
  // Folding one or two lines saves nothing.
  return blocks.reduce<DiffBlock[]>((out, block) => {
    const hidden = block.hidden && block.rows.length > 2;
    const last = out.at(-1);
    if (last && last.hidden === hidden) last.rows.push(...block.rows);
    else out.push({ hidden, rows: [...block.rows] });
    return out;
  }, []);
}
