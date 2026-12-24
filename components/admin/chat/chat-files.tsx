"use client";

import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileArchive,
  FileAudio,
  FileSpreadsheet,
  FileText,
  FileVideo,
  X,
} from "lucide-react";

import { VoiceNote } from "@/components/admin/chat/voice-note";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  fileKind,
  fileSize,
  fileUrl,
  isVoice,
  type ChatFile,
} from "@/lib/chat/messages";
import { cn } from "@/lib/utils";

export type OpenImages = { files: ChatFile[]; index: number };

export function FileIcon({
  file,
  className,
}: {
  file: { name: string; type: string };
  className?: string;
}) {
  const kind = fileKind(file);
  const Icon =
    kind === "audio"
      ? FileAudio
      : kind === "video"
        ? FileVideo
        : /\.(xlsx?|csv|ods|numbers)$/i.test(file.name)
          ? FileSpreadsheet
          : /\.(zip|rar|7z|tar|gz)$/i.test(file.name)
            ? FileArchive
            : FileText;
  return <Icon className={className} />;
}

function FileCard({ file }: { file: ChatFile }) {
  const opens = file.type === "application/pdf";
  return (
    <div className="flex w-72 max-w-full items-center gap-2.5 rounded-xl bg-black/[0.04] p-2">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white text-black/60">
        <FileIcon file={file} className="size-4" />
      </span>
      <a
        href={fileUrl(file, !opens)}
        target={opens ? "_blank" : undefined}
        rel="noopener noreferrer"
        className="min-w-0 flex-1"
      >
        <span className="block truncate text-[13px] font-medium">
          {file.name}
        </span>
        <span className="block text-[11px] text-black/55 tabular-nums">
          {fileSize(file.size)}
        </span>
      </a>
      <Button asChild variant="ghost" size="icon-sm">
        <a href={fileUrl(file, true)} aria-label={`Download ${file.name}`}>
          <Download />
        </a>
      </Button>
    </div>
  );
}

function Video({ file }: { file: ChatFile }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <FileCard file={file} />;
  return (
    <video
      controls
      playsInline
      preload="metadata"
      src={`${fileUrl(file)}#t=0.1`}
      aria-label={file.name}
      onError={() => setBroken(true)}
      className="bg-gd-dark-background max-h-80 w-72 max-w-full rounded-xl"
      style={{ aspectRatio: `${file.width ?? 16} / ${file.height ?? 9}` }}
    />
  );
}

export function ChatFiles({
  files,
  onOpen,
}: {
  files: ChatFile[];
  onOpen: (open: OpenImages) => void;
}) {
  const images = files.filter((file) => fileKind(file) === "image");
  const others = files.filter((file) => fileKind(file) !== "image");
  const shown = images.length > 4 ? images.slice(0, 4) : images;
  const single = images.length === 1;

  return (
    <div className="space-y-1.5">
      {shown.length ? (
        <div
          className={cn("grid w-72 max-w-full gap-1", !single && "grid-cols-2")}
        >
          {shown.map((file, index) => (
            <button
              key={file.path}
              type="button"
              aria-label={`Open ${file.name}`}
              onClick={() => onOpen({ files: images, index })}
              className="relative overflow-hidden rounded-xl bg-black/[0.06]"
              style={{
                aspectRatio: single
                  ? Math.max(0.7, (file.width ?? 4) / (file.height ?? 3))
                  : 1,
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={fileUrl(file)}
                alt={file.name}
                loading="lazy"
                draggable={false}
                className="absolute inset-0 size-full object-cover"
              />
              {index === 3 && images.length > 4 ? (
                <span className="absolute inset-0 grid place-items-center bg-black/50 text-xl font-semibold text-white">
                  +{images.length - 4}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
      {others.map((file) => {
        const kind = fileKind(file);
        if (isVoice(file)) return <VoiceNote key={file.path} file={file} />;
        if (kind === "video") return <Video key={file.path} file={file} />;
        if (kind === "audio")
          return (
            <audio
              key={file.path}
              controls
              preload="metadata"
              src={fileUrl(file)}
              aria-label={file.name}
              className="w-72 max-w-full"
            />
          );
        return <FileCard key={file.path} file={file} />;
      })}
    </div>
  );
}

export function ImageViewer({
  open,
  onChange,
  link = fileUrl,
}: {
  open: OpenImages | null;
  onChange: (open: OpenImages | null) => void;
  // Where a photo is opened from; task Resources use their own bucket.
  link?: (file: ChatFile, download?: boolean) => string;
}) {
  const file = open?.files[open.index];
  const many = (open?.files.length ?? 0) > 1;
  const move = (step: number) => {
    if (!open) return;
    const count = open.files.length;
    onChange({ ...open, index: (open.index + step + count) % count });
  };

  return (
    <Dialog open={Boolean(file)} onOpenChange={() => onChange(null)}>
      <DialogContent
        data-keep-colours
        showCloseButton={false}
        aria-describedby={undefined}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") move(-1);
          if (event.key === "ArrowRight") move(1);
        }}
        className="flex h-dvh w-screen max-w-none flex-col gap-0 rounded-none bg-black/95 p-0 text-white ring-0 sm:max-w-none"
      >
        {file ? (
          <>
            <div className="flex items-center gap-1 px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
              <DialogTitle className="min-w-0 flex-1 truncate text-sm font-medium text-white">
                {file.name}
              </DialogTitle>
              <Button
                asChild
                variant="ghost"
                size="icon"
                className="text-white hover:bg-white/15 hover:text-white"
              >
                <a href={link(file, true)} aria-label="Download">
                  <Download />
                </a>
              </Button>
              <DialogClose asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Close"
                  className="text-white hover:bg-white/15 hover:text-white"
                >
                  <X />
                </Button>
              </DialogClose>
            </div>
            <div className="relative min-h-0 flex-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={link(file)}
                alt={file.name}
                className="absolute inset-0 size-full object-contain p-2"
              />
              {many ? (
                <>
                  <Button
                    variant="ghost"
                    size="icon-lg"
                    aria-label="Previous"
                    onClick={() => move(-1)}
                    className="absolute top-1/2 left-2 -translate-y-1/2 bg-black/40 text-white hover:bg-black/60 hover:text-white"
                  >
                    <ChevronLeft />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-lg"
                    aria-label="Next"
                    onClick={() => move(1)}
                    className="absolute top-1/2 right-2 -translate-y-1/2 bg-black/40 text-white hover:bg-black/60 hover:text-white"
                  >
                    <ChevronRight />
                  </Button>
                </>
              ) : null}
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
