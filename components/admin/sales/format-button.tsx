"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { ArrowUp, WandSparkles } from "lucide-react";
import { toast } from "sonner";

import type { IdeaEditorHandle } from "@/components/admin/projects/idea-editor";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Progress } from "@/components/ui/progress";
import type { FormatOutcome } from "@/lib/projects/format-doc";
import { mergePlans, splitParts } from "@/lib/projects/format-plan";
import {
  ASK_LIMIT,
  FORMAT_DEADLINE,
  FORMAT_LIMIT,
  LINE_LIMIT,
  readPlan,
  type FormatPlan,
} from "@/lib/sales/format-rules";

const TOO_LONG =
  "This is too long to format at once. Select a part and format that.";
const FAILED = "The formatter is not working right now. Try again.";
const PARALLEL = 4;

const NOT_DONE: Record<Exclude<FormatOutcome, "done" | "same">, string> = {
  changed: "The notes changed while formatting, so nothing was replaced.",
  words: "Something went wrong, so nothing was replaced. Try again.",
  empty: "Nothing came back. Try again.",
};

export type FormatState = { percent: number; step: string };

async function ask(
  lines: string[],
  request: string,
  signal: AbortSignal,
): Promise<FormatPlan> {
  const response = await fetch("/api/sales/format", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ lines, ask: request }),
    signal,
  });
  const data = (await response.json().catch(() => null)) as {
    plan?: unknown;
    error?: unknown;
  } | null;
  const plan = response.ok ? readPlan(data?.plan) : null;
  if (plan) return plan;
  throw new Error(typeof data?.error === "string" ? data.error : FAILED);
}

// Shown over the notes while they are formatted.
export function FormatOverlay({ state }: { state: FormatState | null }) {
  if (!state) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[min(30%,9rem)] z-10 flex justify-center px-4">
      <div
        role="status"
        aria-live="polite"
        className="bg-card w-full max-w-72 rounded-lg border px-3.5 py-3 shadow-md"
      >
        <div className="mb-2 flex items-center justify-between gap-3 text-xs">
          <span className="font-medium">{state.step}</span>
          <span className="text-muted-foreground tabular-nums">
            {state.percent}%
          </span>
        </div>
        <Progress value={state.percent} className="h-1.5" />
      </div>
    </div>
  );
}

export function FormatButton({
  editor,
  onProgress,
}: {
  editor: RefObject<IdeaEditorHandle | null>;
  onProgress?: (state: FormatState | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<FormatState | null>(null);
  const [selected, setSelected] = useState(false);
  const [request, setRequest] = useState("");
  const stop = useRef<AbortController | null>(null);
  const gone = useRef(false);
  const busy = state !== null;

  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      stop.current?.abort();
    };
  }, []);

  const show = (next: FormatState | null) => {
    setState(next);
    onProgress?.(next);
  };

  const run = async (wanted: string) => {
    const handle = editor.current;
    if (!handle || busy) return;
    setOpen(false);
    const job = handle.startFormat();
    if (!job) {
      toast("Nothing to format yet");
      return;
    }
    if (
      job.text.length > LINE_LIMIT ||
      job.text.reduce((sum, line) => sum + line.length, 0) > FORMAT_LIMIT
    ) {
      toast.error(TOO_LONG);
      return;
    }

    const parts = splitParts(job.lines, job.text);
    const plans: (FormatPlan | null)[] = parts.map(() => null);
    const begun = parts.map(() => 0);
    const ended = parts.map(() => false);
    const problems: string[] = [];
    const control = new AbortController();
    stop.current = control;
    let late = false;
    let step = "Cleaning up";
    show({ percent: 4, step });

    const deadline = window.setTimeout(() => {
      late = true;
      control.abort();
    }, FORMAT_DEADLINE);
    // Finished parts count fully, running parts move towards done on a curve.
    const tick = window.setInterval(() => {
      const now = performance.now();
      const share =
        parts.reduce((sum, part, index) => {
          if (ended[index]) return sum + 1;
          if (!begun[index]) return sum;
          const expected = 1_500 + 30 * (part.end - part.start);
          return sum + 0.95 * (1 - Math.exp(-(now - begun[index]) / expected));
        }, 0) / parts.length;
      const done = ended.filter(Boolean).length;
      step =
        parts.length > 1
          ? `${done} of ${parts.length} parts done`
          : "Formatting";
      show({ percent: Math.max(4, Math.round(4 + 91 * share)), step });
    }, 150);

    let next = 0;
    const work = async () => {
      while (next < parts.length && !control.signal.aborted) {
        const index = next++;
        const part = parts[index];
        begun[index] = performance.now();
        try {
          plans[index] = await ask(
            job.text.slice(part.start, part.end),
            wanted,
            control.signal,
          );
        } catch (error) {
          if (!control.signal.aborted)
            problems.push(error instanceof Error ? error.message : FAILED);
        } finally {
          ended[index] = true;
        }
      }
    };

    try {
      await Promise.all(
        Array.from({ length: Math.min(PARALLEL, parts.length) }, work),
      );
    } finally {
      window.clearTimeout(deadline);
      window.clearInterval(tick);
      if (stop.current === control) stop.current = null;
    }
    if (gone.current) return;

    show({ percent: 100, step: "Applying" });
    const missing = plans.filter((plan) => !plan).length;
    const why = late ? "The formatter took too long." : (problems[0] ?? FAILED);
    const undo = { label: "Undo", onClick: () => handle.undo() };
    const outcome = handle.finishFormat(job, mergePlans(parts, plans));
    show(null);

    if (outcome === "done") {
      setRequest("");
      if (!missing) toast.success("Formatted", { action: undo });
      else if (missing === parts.length)
        toast("Cleaned up only", { description: why, action: undo });
      else
        toast.success("Formatted", {
          description: late
            ? "A part took too long, so it was only cleaned up."
            : "A part was only cleaned up.",
          action: undo,
        });
    } else if (outcome === "same") {
      if (missing === parts.length) toast.error(why);
      else toast("Already looks good");
    } else {
      toast.error(NOT_DONE[outcome]);
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setSelected(editor.current?.hasSelection() ?? false);
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy}
          onMouseDown={(event) => event.preventDefault()}
          className="shrink-0"
        >
          {busy ? <Spinner /> : <WandSparkles data-icon="inline-start" />}
          {busy ? (
            <span className="tabular-nums">Formatting {state.percent}%</span>
          ) : (
            "Format"
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(92vw,22rem)] space-y-2 p-2.5"
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <Button type="button" onClick={() => void run("")} className="w-full">
          <WandSparkles data-icon="inline-start" />
          {selected ? "Format selected text" : "Format all"}
        </Button>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (request.trim()) void run(request.trim());
          }}
        >
          <InputGroup className="h-9 md:h-8">
            <InputGroupInput
              value={request}
              maxLength={ASK_LIMIT}
              onChange={(event) => setRequest(event.target.value)}
              placeholder="Or say what to change, like bold the dates"
              aria-label="What to change"
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                type="submit"
                variant="secondary"
                size="icon-xs"
                aria-label="Format with this"
              >
                <ArrowUp />
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        </form>
      </PopoverContent>
    </Popover>
  );
}
