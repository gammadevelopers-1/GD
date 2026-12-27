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
import { formatShortDay, formatTime } from "@/lib/booking/schedule";
import { checkDoc, readLongDoc, type Doc } from "@/lib/sales/brief";
import type { Newer, Written } from "@/lib/sales/types";
import type { SalesResult } from "@/data/sales";
import { cn } from "@/lib/utils";

// What this tab last knew about each document, and its saves, one after another.
const kept = new Map<string, { doc: Doc; rev: number; saved: boolean }>();
const queue = new Map<string, Promise<unknown>>();

function ours(key: string, rev: number) {
  const last = kept.get(key);
  return last && (!last.saved || last.rev > rev) ? last : null;
}

const plain = (value: unknown) =>
  JSON.stringify(value, (_, item: unknown) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : item,
  );

export type Save = (
  doc: unknown,
  seen: number | null,
) => Promise<SalesResult<Written>>;

export type Edited = { by?: string | null; at?: string | null };

export function DocBox({
  id: key,
  title,
  heading,
  initial,
  rev = 0,
  edited,
  timezone,
  personId,
  meetingId = null,
  placeholder,
  onSave,
  className,
}: {
  id: string;
  title: string;
  heading?: React.ReactNode;
  initial: Doc;
  rev?: number;
  edited?: Edited;
  timezone: string;
  personId: string;
  meetingId?: string | null;
  placeholder: string;
  onSave: Save;
  className?: string;
}) {
  const [start, setStart] = useState<Doc>(() => ours(key, rev)?.doc ?? initial);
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
  const [written, setWritten] = useState<Doc | null>(null);
  const [newer, setNewer] = useState<{ rev: number; found: Newer } | null>(
    null,
  );
  const clash = useRef(false);
  const known = useRef(ours(key, rev)?.rev ?? rev);
  const canChange = useCanChange();
  const { pending, problem, save } = useSave();

  if (initial !== seen) {
    setSeen(initial);
    if (
      state !== "typing" &&
      !newer &&
      !ours(key, rev) &&
      plain(initial) !== plain(written ?? start)
    ) {
      setWritten(null);
      setStart(initial);
      setState("idle");
      setRound((count) => count + 1);
    }
  }

  useEffect(() => {
    latest.current = start;
    stored.current =
      kept.get(key)?.saved === false ? "" : JSON.stringify(start);
  }, [start, key]);

  useEffect(() => {
    if (rev > known.current && plain(initial) === plain(latest.current))
      known.current = rev;
  }, [start, initial, rev]);

  useEffect(() => {
    keep.current = onSave;
  }, [onSave]);

  const commit = useCallback(
    (leaving = false) => {
      if (timer.current) window.clearTimeout(timer.current);
      const text = JSON.stringify(latest.current);
      if (text === stored.current) return;
      const doc = JSON.parse(text) as Doc;
      const entry = { doc, rev: known.current, saved: false };
      kept.set(key, entry);
      if (clash.current) return;
      const before = queue.get(key);
      const work = async () => {
        await before?.catch(() => {});
        if (clash.current)
          return { ok: true as const, data: { rev: known.current } };
        const result = await keep.current(doc, known.current);
        if (result.ok && result.data.newer) clash.current = true;
        else if (result.ok) {
          known.current = result.data.rev;
          entry.rev = result.data.rev;
        }
        return result;
      };
      save(
        () => {
          const running = work();
          queue.set(key, running);
          return running;
        },
        {
          loud: leaving,
          done: (answer) => {
            if (answer.newer) {
              setNewer({ rev: answer.rev, found: answer.newer });
              return;
            }
            if (clash.current) return;
            entry.saved = true;
            stored.current = text;
            setWritten(doc);
            if (JSON.stringify(latest.current) === text) setState("saved");
          },
        },
      );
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

  const settle = (both: boolean) => {
    if (!newer) return;
    const theirs = readLongDoc(newer.found.doc);
    const typed = JSON.parse(JSON.stringify(latest.current)) as Doc;
    const cleaned = checkDoc(typed, true);
    const mine = typeof cleaned === "string" ? typed : cleaned;
    clash.current = false;
    known.current = newer.rev;
    stored.current = JSON.stringify(theirs);
    setNewer(null);
    const shared = new Set(theirs.content.map(plain));
    const extra = mine.content.filter((node) => !shared.has(plain(node)));
    const next =
      both && extra.length
        ? {
            ...theirs,
            content: [...theirs.content, { type: "horizontalRule" }, ...extra],
          }
        : theirs;
    kept.set(key, { doc: next, rev: newer.rev, saved: next === theirs });
    setStart(next);
    setWritten(null);
    setState("idle");
    setRound((count) => count + 1);
    if (!both) return;
    latest.current = next;
    timer.current = window.setTimeout(() => commit(), 0);
  };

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
        : state === "idle" && edited?.by && edited.at
          ? `Edited by ${edited.by}, ${formatShortDay(edited.at, timezone)}`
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
      {newer ? (
        <div
          role="alert"
          className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 py-2 pr-2 pl-3.5 text-sm sm:mx-5"
        >
          <span>
            {newer.found.mine
              ? "You changed this in another tab"
              : `${newer.found.by ?? "Someone"} changed this`}
            {newer.found.at
              ? ` at ${formatTime(newer.found.at, timezone)}`
              : ""}
          </span>
          <span className="flex gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => settle(false)}
            >
              Use {newer.found.mine ? "that one" : "theirs"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => settle(true)}
            >
              Keep both
            </Button>
          </span>
        </div>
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
