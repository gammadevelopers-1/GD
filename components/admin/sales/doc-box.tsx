"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";

import { finishUpload, startUpload } from "@/app/(admin)/sales/actions";
import {
  IdeaEditor,
  type IdeaEditorHandle,
} from "@/components/admin/projects/idea-editor";
import { FormatButton } from "@/components/admin/sales/format-button";
import { Problem } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import { useSave } from "@/components/admin/sales/use-save";
import { PANEL } from "@/lib/admin-ui";
import type { Doc } from "@/lib/sales/brief";
import type { SalesResult } from "@/data/sales";
import { cn } from "@/lib/utils";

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
  const [start] = useState(initial);
  const editor = useRef<IdeaEditorHandle>(null);
  const picker = useRef<HTMLInputElement>(null);
  const latest = useRef<unknown>(start);
  const stored = useRef(JSON.stringify(start));
  const timer = useRef<number | null>(null);
  const keep = useRef(onSave);
  const [state, setState] = useState<"idle" | "typing" | "saved">("idle");
  const [uploading, setUploading] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [formatting, setFormatting] = useState(false);
  const { pending, problem, save } = useSave();

  useEffect(() => {
    keep.current = onSave;
  }, [onSave]);

  const commit = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    const text = JSON.stringify(latest.current);
    if (text === stored.current) return;
    const doc: unknown = JSON.parse(text);
    save(() => keep.current(doc), {
      done: () => {
        stored.current = text;
        setState("saved");
      },
    });
  }, [save]);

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
    window.addEventListener("pagehide", commit);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("beforeunload", onLeave);
      window.removeEventListener("pagehide", commit);
      commit();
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
    <section
      className={cn(
        PANEL,
        "flex min-w-0 flex-col overflow-hidden bg-white",
        className,
      )}
    >
      <div className="flex min-h-12 items-center justify-between gap-3 border-b border-black/[0.07] px-4 sm:px-5">
        {heading ?? (
          <h2 className="text-[14px] font-semibold tracking-[-0.02em]">
            {title}
          </h2>
        )}
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-live="polite"
            className="truncate text-[11.5px] text-black/45"
          >
            {status}
          </span>
          <FormatButton editor={editor} onBusy={setFormatting} />
          <Button
            type="button"
            variant="admin-ghost"
            size="admin-xs"
            onClick={async () => {
              const copied = await editor.current?.copyText();
              if (copied) toast.success("Copied");
              else toast("Nothing to copy yet");
            }}
            className="shrink-0 text-[12px]!"
          >
            <Copy className="size-3.5" />
            Copy
          </Button>
        </div>
      </div>
      {problem || failed ? (
        <Problem className="mx-4 mt-3 sm:mx-5">
          {failed ?? problem?.message}
        </Problem>
      ) : null}
      <div
        aria-busy={formatting}
        className={cn(
          "flex min-h-0 flex-1 flex-col transition-opacity duration-200",
          formatting && "pointer-events-none opacity-55 select-none",
        )}
      >
        <IdeaEditor
          ref={editor}
          initialDoc={start}
          editable
          placeholder={placeholder}
          attachEndpoint="/api/sales/attachment"
          onAttach={() => picker.current?.click()}
          attaching={Boolean(uploading)}
          onFiles={upload}
          contentClassName="mx-auto max-w-[46rem] px-2 sm:px-4"
          onChange={(doc) => {
            latest.current = doc;
            setState("typing");
            if (timer.current) window.clearTimeout(timer.current);
            timer.current = window.setTimeout(commit, 1200);
          }}
        />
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
    </section>
  );
}
