"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";

import { useCanChange, WriteOnly } from "@/components/admin/can-change";
import { finishUpload, startUpload } from "@/app/(admin)/sales/actions";
import {
  IdeaEditor,
  type IdeaEditorHandle,
} from "@/components/admin/projects/idea-editor";
import {
  FormatButton,
  FormatOverlay,
  type FormatState,
} from "@/components/admin/sales/format-button";
import { Problem } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import { useSave } from "@/components/admin/sales/use-save";
import { Card } from "@/components/ui/card";
import type { Doc } from "@/lib/sales/brief";
import type { SalesResult } from "@/data/sales";
import { cn } from "@/lib/utils";

const RECENT = 60_000;
const kept = new Map<string, { doc: Doc; at: number; saved: boolean }>();

function recent(key: string) {
  const last = kept.get(key);
  return last && (!last.saved || Date.now() - last.at < RECENT)
    ? last.doc
    : null;
}

const plain = (value: unknown) =>
  JSON.stringify(value, (_, item: unknown) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : item,
  );

export function DocBox({
  title,
  heading,
  initial,
  personId,
  meetingId = null,
  placeholder,
  onSave,
  className,
}: {
  title: string;
  heading?: React.ReactNode;
  initial: Doc;
  personId: string;
  meetingId?: string | null;
  placeholder: string;
  onSave: (doc: unknown) => Promise<SalesResult>;
  className?: string;
}) {
  const key = [personId, meetingId, title].join();
  const [start, setStart] = useState<Doc>(() => recent(key) ?? initial);
  const [seen, setSeen] = useState(initial);
  const [round, setRound] = useState(0);
  const editor = useRef<IdeaEditorHandle>(null);
  const picker = useRef<HTMLInputElement>(null);
  const latest = useRef<unknown>(start);
  const stored = useRef(JSON.stringify(start));
  const timer = useRef<number | null>(null);
  const keep = useRef(onSave);
  const [state, setState] = useState<"idle" | "typing" | "saved">("idle");
  const [uploading, setUploading] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [formatting, setFormatting] = useState<FormatState | null>(null);
  const canChange = useCanChange();
  const { pending, problem, save } = useSave();

  if (initial !== seen) {
    setSeen(initial);
    if (state === "idle" && !recent(key) && plain(initial) !== plain(start)) {
      setStart(initial);
      setRound((count) => count + 1);
    }
  }

  useEffect(() => {
    latest.current = start;
    stored.current =
      kept.get(key)?.saved === false ? "" : JSON.stringify(start);
  }, [start, key]);

  useEffect(() => {
    keep.current = onSave;
  }, [onSave]);

  const commit = useCallback(
    (leaving = false) => {
      if (timer.current) window.clearTimeout(timer.current);
      const text = JSON.stringify(latest.current);
      if (text === stored.current) return;
      const doc = JSON.parse(text) as Doc;
      const entry = { doc, at: Date.now(), saved: false };
      kept.set(key, entry);
      save(() => keep.current(doc), {
        loud: leaving,
        done: () => {
          entry.saved = true;
          stored.current = text;
          setState("saved");
        },
      });
    },
    [save, key],
  );

  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === "hidden") commit();
    };
    const onLeave = (event: BeforeUnloadEvent) => {
      if (JSON.stringify(latest.current) === stored.current) return;
      commit();
      event.preventDefault();
      event.returnValue = "";
    };
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("beforeunload", onLeave);
    const onHide = () => commit();
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("beforeunload", onLeave);
      window.removeEventListener("pagehide", onHide);
      commit(true);
    };
  }, [commit]);

  const upload = useCallback(
    async (files: File[]) => {
      setFailed(null);
      for (const file of files) {
        setUploading(file.name);
        try {
          const begun = await startUpload(personId, {
            name: file.name,
            size: file.size,
          });
          if (!begun.ok) throw new Error(begun.message);
          const sent = await fetch(begun.data.url, {
            method: "PUT",
            headers: {
              "Content-Type": file.type || "application/octet-stream",
            },
            body: file,
          });
          if (!sent.ok) throw new Error("The upload was refused. Try again.");
          const kept = await finishUpload(
            { personId, meetingId, direction: "received" },
            {
              path: begun.data.path,
              name: file.name,
              size: file.size,
              type: file.type,
            },
          );
          if (!kept.ok) throw new Error(kept.message);
          editor.current?.insertAttachment({
            path: begun.data.path,
            name: file.name,
            mime: file.type,
            size: file.size,
          });
        } catch (error) {
          setFailed(
            `${file.name}: ${error instanceof Error && error.message !== "Failed to fetch" ? error.message : "The upload did not finish."}`,
          );
          break;
        }
      }
      setUploading(null);
    },
    [personId, meetingId],
  );

  const status = uploading
    ? `Adding ${uploading}`
    : pending
      ? "Saving"
      : state === "saved"
        ? "Saved"
        : "";

  return (
    <Card
      className={cn(
        "has-[[contenteditable=true]:focus]:ring-foreground/30 min-w-0 gap-0 py-0 transition-shadow duration-150",
        className,
      )}
    >
      <div className="border-border flex min-h-12 items-center justify-between gap-2 border-b px-4 sm:gap-3 sm:px-5">
        {heading ?? (
          <h2 className="text-sm font-semibold tracking-[-0.02em]">{title}</h2>
        )}
        <div className="flex min-w-0 items-center sm:gap-2">
          <span
            aria-live="polite"
            className="text-muted-foreground truncate text-xs"
          >
            {status}
          </span>
          <WriteOnly>
            <FormatButton editor={editor} onProgress={setFormatting} />
          </WriteOnly>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={async () => {
              const copied = await editor.current?.copyText();
              if (copied) toast.success("Copied");
              else toast("Nothing to copy yet");
            }}
            className="shrink-0"
          >
            <Copy data-icon="inline-start" />
            Copy
          </Button>
        </div>
      </div>
      {problem || failed ? (
        <Problem className="mx-4 mt-3 sm:mx-5">
          {failed ?? problem?.message}
        </Problem>
      ) : null}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          aria-busy={Boolean(formatting)}
          className={cn(
            "flex min-h-0 flex-1 flex-col transition-opacity duration-200",
            formatting && "pointer-events-none opacity-55 select-none",
          )}
        >
          <IdeaEditor
            key={round}
            ref={editor}
            initialDoc={start}
            editable={canChange}
            placeholder={canChange ? placeholder : "Nothing written yet"}
            attachEndpoint="/api/sales/attachment"
            onAttach={() => picker.current?.click()}
            attaching={Boolean(uploading)}
            onFiles={upload}
            contentClassName="mx-auto max-w-[46rem] px-2 sm:px-4"
            onChange={(doc) => {
              latest.current = doc;
              setState("typing");
              if (timer.current) window.clearTimeout(timer.current);
              timer.current = window.setTimeout(() => commit(), 1200);
            }}
          />
        </div>
        <FormatOverlay state={formatting} />
      </div>
      <input
        ref={picker}
        type="file"
        multiple
        tabIndex={-1}
        aria-hidden
        className="sr-only"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (files.length) upload(files);
        }}
      />
    </Card>
  );
}
