"use client";

import { useRef, useState } from "react";
import { FileText, Link2, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

import {
  addLink,
  finishUpload,
  removeFile,
  startUpload,
} from "@/app/(admin)/sales/actions";
import { ConfirmAction } from "@/components/admin/projects/modal";
import { Nothing, Problem, SubmitButton } from "@/components/admin/sales/parts";
import { TextField } from "@/components/admin/sales/person-fields";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { ICON_BUTTON_DANGER } from "@/lib/admin-ui";
import { formatBytes } from "@/lib/projects/idea-media";
import type { SalesFile } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const DIRECTIONS = [
  { value: "received", label: "They sent it" },
  { value: "sent", label: "We sent it" },
] as const;

type Target = {
  personId: string;
  meetingId: string | null;
  direction: "received" | "sent";
};

function useUploader(target: Target, onDone?: () => void) {
  const [uploading, setUploading] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  async function upload(files: File[]) {
    setFailed(null);
    let added = 0;
    for (const file of files) {
      setUploading(file.name);
      try {
        const start = await startUpload(target.personId, {
          name: file.name,
          size: file.size,
        });
        if (!start.ok) throw new Error(start.message);
        const sent = await fetch(start.data.url, {
          method: "PUT",
          headers: { "Content-Type": file.type || "application/octet-stream" },
          body: file,
        });
        if (!sent.ok) throw new Error("The upload was refused. Try again.");
        const saved = await finishUpload(target, {
          path: start.data.path,
          name: file.name,
          size: file.size,
          type: file.type,
        });
        if (!saved.ok) throw new Error(saved.message);
        added += 1;
      } catch (error) {
        setFailed(
          `${file.name}: ${error instanceof Error && error.message !== "Failed to fetch" ? error.message : "The upload did not finish."}`,
        );
        break;
      }
    }
    setUploading(null);
    if (added) {
      toast.success(added === 1 ? "File added" : `${added} files added`);
      if (added === files.length) onDone?.();
    }
  }

  return { upload, uploading, failed };
}

function DropZone({
  uploading,
  onFiles,
  label,
  className,
}: {
  uploading: string | null;
  onFiles: (files: File[]) => void;
  label: string;
  className?: string;
}) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
      <Button
        type="button"
        variant="admin-dashed"
        size="none"
        disabled={Boolean(uploading)}
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          const files = [...event.dataTransfer.files];
          if (files.length) onFiles(files);
        }}
        className={cn(
          "py-5 text-xs! font-semibold!",
          over && "border-brand/60 bg-brand/[0.06]",
          className,
        )}
      >
        {uploading ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            <span className="truncate">Uploading {uploading}</span>
          </>
        ) : (
          <>
            <Upload className="size-4" />
            {label}
          </>
        )}
      </Button>
    </>
  );
}

export function FileDrop({ personId }: { personId: string }) {
  const { upload, uploading, failed } = useUploader({
    personId,
    meetingId: null,
    direction: "received",
  });
  return (
    <div className="space-y-2">
      <DropZone
        uploading={uploading}
        onFiles={(files) => void upload(files)}
        label="Drop files here or click to add"
        className="py-4"
      />
      {failed ? <Problem>{failed}</Problem> : null}
    </div>
  );
}

export function FileForm({
  personId,
  meetingId,
  first = "received",
  onDone,
}: {
  personId: string;
  meetingId: string | null;
  first?: "received" | "sent";
  onDone?: () => void;
}) {
  const [direction, setDirection] = useState<"received" | "sent">(first);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const { pending, problem, save } = useSave();
  const target = { personId, meetingId, direction };
  const { upload, uploading, failed } = useUploader(target, onDone);

  return (
    <div className="space-y-3.5">
      <div
        role="radiogroup"
        aria-label="Who sent it"
        className="grid grid-cols-2 gap-1.5"
      >
        {DIRECTIONS.map((item) => (
          <Button
            key={item.value}
            type="button"
            role="radio"
            aria-checked={direction === item.value}
            variant="bare"
            size="none"
            onClick={() => setDirection(item.value)}
            className={cn(
              "focus-visible:ring-gd-green/40 h-9 rounded-xl border text-[13px]! transition duration-150 focus-visible:ring-2",
              direction === item.value
                ? "border-gd-panel-dark bg-gd-panel-dark font-semibold! text-white"
                : "border-black/[0.09] bg-white text-black/65 hover:border-black/25 hover:text-black",
            )}
          >
            {item.label}
          </Button>
        ))}
      </div>

      <DropZone
        uploading={uploading}
        onFiles={(files) => void upload(files)}
        label="Drop files here or browse, up to 25 MB"
      />
      {failed ? <Problem>{failed}</Problem> : null}

      <form
        className="grid items-end gap-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          save(() => addLink(target, { name, url }), {
            notice: "Link added",
            done: () => {
              setName("");
              setUrl("");
              onDone?.();
            },
          });
        }}
      >
        <TextField
          id={`file-name-${meetingId ?? "person"}`}
          label="Link name"
          value={name}
          onChange={setName}
          placeholder="Proposal"
          maxLength={200}
        />
        <TextField
          id={`file-url-${meetingId ?? "person"}`}
          label="Link"
          value={url}
          onChange={setUrl}
          placeholder="https://"
          inputMode="url"
        />
        <SubmitButton pending={pending} disabled={!url.trim()} icon={Link2}>
          Add link
        </SubmitButton>
      </form>
      {problem ? <Problem>{problem.message}</Problem> : null}
    </div>
  );
}

export function FileList({ files }: { files: SalesFile[] }) {
  if (!files.length) return <Nothing>No files yet.</Nothing>;
  return (
    <div className="space-y-3.5">
      {DIRECTIONS.map(({ value }) => {
        const list = files.filter((file) => file.direction === value);
        if (!list.length) return null;
        return (
          <div key={value}>
            <p className="font-mono text-[10px] tracking-[0.14em] text-black/50 uppercase">
              {value === "received" ? "From them" : "From us"}
            </p>
            <ul className="mt-1.5 space-y-1">
              {list.map((file) => (
                <FileRow key={file.id} file={file} />
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function FileRow({ file }: { file: SalesFile }) {
  const { pending, save } = useSave();
  const Icon = file.url ? Link2 : FileText;
  return (
    <li className={cn("flex items-center gap-2.5", pending && "opacity-60")}>
      <a
        href={file.url ?? `/api/sales/files/${file.id}`}
        target="_blank"
        rel="noreferrer"
        className="focus-visible:ring-gd-green/40 flex min-w-0 flex-1 items-center gap-2.5 rounded-lg py-1 focus-visible:ring-2 focus-visible:outline-none"
      >
        <Icon className="size-3.5 shrink-0 text-black/45" />
        <span className="min-w-0 truncate text-[13px] font-medium text-black/80 underline-offset-4 hover:underline">
          {file.name}
        </span>
        {file.sizeBytes ? (
          <span className="shrink-0 text-[11.5px] text-black/45 tabular-nums">
            {formatBytes(file.sizeBytes)}
          </span>
        ) : null}
      </a>
      <ConfirmAction
        label={
          <>
            <Trash2 className="size-3.5" />
            <span className="sr-only">Remove {file.name}</span>
          </>
        }
        confirmLabel="Remove"
        question={`Remove ${file.name} from this page?`}
        pending={pending}
        className={ICON_BUTTON_DANGER}
        onConfirm={() =>
          save(() => removeFile(file.id), { notice: "Removed", loud: true })
        }
      />
    </li>
  );
}
