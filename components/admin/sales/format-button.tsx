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
import type { FormatOutcome } from "@/lib/projects/format-doc";
import {
  ASK_LIMIT,
  FORMAT_LIMIT,
  LINE_LIMIT,
  readPlan,
  type FormatPlan,
} from "@/lib/sales/format-rules";

const TOO_LONG =
  "This is too long to format at once. Select a part and format that.";

const NOT_DONE: Record<Exclude<FormatOutcome, "done">, string> = {
  changed: "The notes changed while formatting, so nothing was replaced.",
  words: "Something went wrong, so nothing was replaced. Try again.",
  empty: "Nothing came back. Try again.",
};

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
  throw new Error(
    typeof data?.error === "string"
      ? data.error
      : "The formatter is not working right now. Try again.",
  );
}

export function FormatButton({
  editor,
  onBusy,
}: {
  editor: RefObject<IdeaEditorHandle | null>;
  onBusy?: (busy: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(false);
  const [request, setRequest] = useState("");
  const stop = useRef<AbortController | null>(null);

  useEffect(() => () => stop.current?.abort(), []);

  const run = async (wanted: string) => {
    const handle = editor.current;
    if (!handle || busy) return;
    const job = handle.startFormat();
    setOpen(false);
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
    const control = new AbortController();
    stop.current = control;
    setBusy(true);
    onBusy?.(true);
    try {
      const outcome: FormatOutcome = handle.finishFormat(
        job,
        await ask(job.text, wanted, control.signal),
      );
      if (outcome === "done") {
        setRequest("");
        toast.success("Formatted", {
          action: { label: "Undo", onClick: () => handle.undo() },
        });
      } else {
        toast.error(NOT_DONE[outcome]);
      }
    } catch (error) {
      if (!control.signal.aborted)
        toast.error(
          error instanceof Error
            ? error.message
            : "The formatter is not working right now. Try again.",
        );
    } finally {
      if (stop.current === control) stop.current = null;
      setBusy(false);
      onBusy?.(false);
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
          {busy ? "Formatting" : "Format"}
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
          <InputGroup className="h-9">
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
