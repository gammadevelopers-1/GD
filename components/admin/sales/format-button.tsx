"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { ArrowUp, Loader2, WandSparkles } from "lucide-react";
import { toast } from "sonner";

import type { IdeaEditorHandle } from "@/components/admin/projects/idea-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { FormatOutcome } from "@/lib/projects/format-doc";
import { ASK_LIMIT, FORMAT_LIMIT } from "@/lib/sales/format-rules";

const TOO_LONG =
  "This is too long to format at once. Select a part and format that.";

const NOT_DONE: Record<Exclude<FormatOutcome, "done">, string> = {
  changed: "The notes changed while formatting, so nothing was replaced.",
  words: "It tried to change some words, so nothing was replaced. Try again.",
  files: "A file would have been lost, so nothing was replaced. Try again.",
  empty: "Nothing came back. Try again.",
};

async function ask(html: string, request: string, signal: AbortSignal) {
  const response = await fetch("/api/sales/format", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ html, ask: request }),
    signal,
  });
  const data = (await response.json().catch(() => null)) as {
    html?: unknown;
    error?: unknown;
  } | null;
  if (response.ok && typeof data?.html === "string") return data.html;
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
    if (job.html.length > FORMAT_LIMIT) {
      toast.error(TOO_LONG);
      return;
    }
    const control = new AbortController();
    stop.current = control;
    setBusy(true);
    onBusy?.(true);
    try {
      let outcome: FormatOutcome = "words";
      for (
        let tries = 0;
        tries < 2 && (outcome === "words" || outcome === "files");
        tries++
      ) {
        outcome = handle.finishFormat(
          job,
          await ask(job.html, wanted, control.signal),
        );
      }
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
          variant="admin-ghost"
          size="admin-xs"
          disabled={busy}
          onMouseDown={(event) => event.preventDefault()}
          className="shrink-0 text-[12px]!"
        >
          {busy ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <WandSparkles className="size-3.5" />
          )}
          {busy ? "Formatting" : "Format"}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(92vw,22rem)] space-y-2 rounded-[14px] p-2.5"
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <Button
          type="button"
          variant="admin-primary"
          size="admin-sm"
          onClick={() => void run("")}
          className="w-full text-[12.5px]!"
        >
          <WandSparkles className="size-3.5" />
          {selected ? "Format selected text" : "Format all"}
        </Button>
        <form
          className="flex gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            if (request.trim()) void run(request.trim());
          }}
        >
          <Input
            variant="admin-sm"
            value={request}
            maxLength={ASK_LIMIT}
            onChange={(event) => setRequest(event.target.value)}
            placeholder="Or say what to change, like bold the dates"
            aria-label="What to change"
            className="min-w-0 flex-1 text-[12.5px]"
          />
          <Button
            type="submit"
            variant="admin-secondary"
            size="admin-sm"
            disabled={!request.trim()}
            aria-label="Format with this"
            className="shrink-0 px-2.5"
          >
            <ArrowUp className="size-3.5" />
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
