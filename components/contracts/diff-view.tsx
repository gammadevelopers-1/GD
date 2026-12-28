"use client";

import { useMemo, useState } from "react";
import { UnfoldVertical } from "lucide-react";

import { Button } from "@/components/ui/button";
import { foldDiff, type Diff, type DiffRow } from "@/lib/contracts/diff";
import { cn } from "@/lib/utils";

const LOOK = {
  same: { sign: "", row: "", word: "", says: "" },
  restyled: {
    sign: "~",
    row: "bg-blue-600/8",
    word: "",
    says: "Only the formatting changed: ",
  },
  removed: {
    sign: "−",
    row: "bg-red-600/10",
    word: "bg-red-600/25 line-through decoration-1",
    says: "Removed: ",
  },
  added: {
    sign: "+",
    row: "bg-gd-green/10",
    word: "bg-gd-green/30",
    says: "Added: ",
  },
} as const;

// What changed between two versions, line by line.
export function DiffView({ diff }: { diff: Diff }) {
  const blocks = useMemo(() => foldDiff(diff.rows), [diff]);
  const [opened, setOpened] = useState<number[]>([]);

  if (!diff.added && !diff.removed && !diff.restyled)
    return (
      <p className="text-muted-foreground px-5 py-10 text-center text-sm">
        No words changed.
      </p>
    );

  return (
    <div className="py-3 text-sm leading-6">
      {blocks.map((block, index) =>
        block.hidden && !opened.includes(index) ? (
          <Button
            key={index}
            type="button"
            variant="bare"
            size="none"
            onClick={() => setOpened([...opened, index])}
            className="text-muted-foreground my-1 flex min-h-10 w-full items-center gap-2 border-y border-black/[0.06] bg-black/[0.03] px-4 text-left text-[13px] hover:bg-black/[0.06] md:min-h-8"
          >
            <UnfoldVertical className="size-3.5" />
            Show {block.rows.length} lines that did not change
          </Button>
        ) : (
          block.rows.map((row, line) => (
            <Row key={`${index}-${line}`} row={row} />
          ))
        ),
      )}
    </div>
  );
}

function Row({ row: { kind, line, parts } }: { row: DiffRow }) {
  const look = LOOK[kind];
  const Words = kind === "removed" ? "del" : kind === "added" ? "ins" : "span";
  return (
    <div
      className={cn("flex gap-2 px-4 py-0.5 no-underline", look.row)}
      title={kind === "restyled" ? "Only the formatting changed" : undefined}
    >
      <span
        aria-hidden
        className="text-muted-foreground w-3 shrink-0 text-center font-mono select-none"
      >
        {look.sign}
      </span>
      <span
        style={{ paddingLeft: `${Math.min(line.depth, 6) * 1.1}rem` }}
        className={cn(
          "min-w-0 flex-1 [overflow-wrap:anywhere]",
          line.heading && "font-semibold",
        )}
      >
        {look.says ? <span className="sr-only">{look.says}</span> : null}
        {line.mark ? (
          <span className="text-muted-foreground mr-2">{line.mark}</span>
        ) : null}
        <Words className="no-underline">
          {parts.map((part, index) =>
            part.changed ? (
              <span key={index} className={cn("rounded-[3px]", look.word)}>
                {part.text}
              </span>
            ) : (
              part.text
            ),
          )}
        </Words>
      </span>
    </div>
  );
}

export function DiffCount({ diff }: { diff: Diff }) {
  return (
    <span className="text-[13px] font-medium tabular-nums">
      <span className="text-gd-green-ink">+{diff.added}</span>{" "}
      <span className="text-red-800">−{diff.removed}</span>
      <span className="sr-only"> lines added and removed</span>
    </span>
  );
}
