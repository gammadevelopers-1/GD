import type { Editor, JSONContent } from "@tiptap/core";
import { Fragment, type Node as DocNode } from "@tiptap/pm/model";

import {
  applyPlan,
  linesForModel,
  toLines,
  wordsOf,
  type FormatLine,
} from "@/lib/projects/format-plan";
import { tidyNodes } from "@/lib/projects/tidy-doc";
import type { FormatPlan } from "@/lib/sales/format-rules";

export type FormatJob = {
  from: number;
  to: number;
  doc: DocNode;
  lines: FormatLine[];
  text: string[];
};

export type FormatOutcome = "done" | "same" | "changed" | "words" | "empty";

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
  const lines = toLines(tidyNodes(nodes));
  if (!lines.some((line) => line.kind !== "fixed")) return null;
  return { from, to, doc, lines, text: linesForModel(lines) };
}

export function finishFormat(
  editor: Editor,
  job: FormatJob,
  plan: FormatPlan,
): FormatOutcome {
  if (!editor.state.doc.eq(job.doc)) return "changed";
  const nodes = applyPlan(job.lines, plan);
  if (!nodes.length) return "empty";
  const before = wordsOf(applyPlan(job.lines, { blocks: [], marks: [] }));
  const after = wordsOf(nodes);
  if (
    before.length !== after.length ||
    before.some((word, index) => word !== after[index])
  )
    return "words";
  const old = job.doc.slice(job.from, job.to).content;
  if (Fragment.fromJSON(editor.schema, nodes).eq(old)) return "same";
  editor
    .chain()
    .insertContentAt({ from: job.from, to: job.to }, nodes, {
      updateSelection: false,
    })
    .run();
  return "done";
}
