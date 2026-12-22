"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import {
  Camera,
  FileText,
  Images,
  Paperclip,
  SendHorizontal,
  Smile,
  X,
} from "lucide-react";

import { FileIcon } from "@/components/admin/chat/chat-files";
import { Quote } from "@/components/admin/chat/chat-message";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { fileKind, fileSize, type ChatMessage } from "@/lib/chat/messages";
import type { PickedFile } from "@/lib/chat/upload";

const EmojiPanel = dynamic(
  () => import("@/components/admin/chat/emoji-panel"),
  {
    ssr: false,
    loading: () => (
      <div className="grid h-80 place-items-center">
        <Spinner />
      </div>
    ),
  },
);

function Picked({
  item,
  onRemove,
}: {
  item: PickedFile;
  onRemove: () => void;
}) {
  const kind = fileKind(item.file);
  return (
    <li className="relative shrink-0">
      {kind === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={item.url}
          alt={item.file.name}
          className="size-16 rounded-xl object-cover"
        />
      ) : kind === "video" ? (
        <video
          muted
          playsInline
          preload="metadata"
          src={`${item.url}#t=0.1`}
          aria-label={item.file.name}
          className="size-16 rounded-xl bg-black object-cover"
        />
      ) : (
        <div className="flex h-16 w-44 items-center gap-2 rounded-xl bg-white px-3">
          <FileIcon
            file={item.file}
            className="size-4 shrink-0 text-black/50"
          />
          <span className="min-w-0 text-xs">
            <span className="block truncate font-medium">{item.file.name}</span>
            <span className="text-black/45 tabular-nums">
              {fileSize(item.file.size)}
            </span>
          </span>
        </div>
      )}
      <Button
        type="button"
        size="icon-xs"
        aria-label={`Remove ${item.file.name}`}
        onClick={onRemove}
        className="bg-foreground text-background hover:bg-foreground/80 absolute -top-1.5 -right-1.5 rounded-full"
      >
        <X />
      </Button>
    </li>
  );
}

export function ChatComposer({
  inputRef,
  me,
  text,
  picked,
  reading,
  replyTo,
  onText,
  onFiles,
  onRemove,
  onCancelReply,
  onSend,
}: {
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  me: string;
  text: string;
  picked: PickedFile[];
  reading: boolean;
  replyTo: ChatMessage | null;
  onText: (text: string) => void;
  onFiles: (files: File[]) => void;
  onRemove: (key: string) => void;
  onCancelReply: () => void;
  onSend: () => void;
}) {
  const media = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const documents = useRef<HTMLInputElement>(null);
  const [emojis, setEmojis] = useState(false);

  const take = (event: React.ChangeEvent<HTMLInputElement>) => {
    onFiles([...(event.target.files ?? [])]);
    event.target.value = "";
  };

  function insert(emoji: string) {
    const input = inputRef.current;
    const start = input?.selectionStart ?? text.length;
    const end = input?.selectionEnd ?? text.length;
    onText(text.slice(0, start) + emoji + text.slice(end));
    requestAnimationFrame(() =>
      input?.setSelectionRange(start + emoji.length, start + emoji.length),
    );
  }

  return (
    <form
      className="border-t border-black/[0.06] p-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSend();
      }}
    >
      {replyTo ? (
        <div className="mb-2 flex items-center gap-2 rounded-xl bg-white p-2">
          <div className="min-w-0 flex-1">
            <Quote quote={replyTo} me={me} />
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Cancel reply"
            onClick={onCancelReply}
          >
            <X />
          </Button>
        </div>
      ) : null}
      {picked.length || reading ? (
        <ul className="mb-1 flex items-center gap-3 overflow-x-auto pt-2 pr-2 pb-1">
          {picked.map((item) => (
            <Picked
              key={item.key}
              item={item}
              onRemove={() => onRemove(item.key)}
            />
          ))}
          {reading ? (
            <li>
              <Spinner />
            </li>
          ) : null}
        </ul>
      ) : null}

      <input
        ref={media}
        type="file"
        accept="image/*,video/*"
        multiple
        hidden
        data-pick="media"
        onChange={take}
      />
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={take}
      />
      <input
        ref={documents}
        type="file"
        multiple
        hidden
        data-pick="document"
        onChange={take}
      />

      <div className="flex items-end gap-1.5">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              aria-label="Attach"
              className="size-10 shrink-0 px-0"
            >
              <Paperclip className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-48">
            <DropdownMenuItem onSelect={() => media.current?.click()}>
              <Images />
              Photos and videos
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => camera.current?.click()}
              className="hidden pointer-coarse:flex"
            >
              <Camera />
              Camera
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => documents.current?.click()}>
              <FileText />
              Document
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="relative min-w-0 flex-1">
          <Textarea
            ref={inputRef}
            variant="admin"
            aria-label="Message"
            rows={1}
            value={text}
            maxLength={4000}
            placeholder="Write a message"
            className="block field-sizing-content max-h-40 min-h-10 w-full resize-none py-2.5 pr-10"
            onChange={(event) => onText(event.target.value)}
            onPaste={(event) => {
              const files = [...event.clipboardData.files];
              if (!files.length) return;
              event.preventDefault();
              onFiles(files);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape" && replyTo) onCancelReply();
              if (
                event.key !== "Enter" ||
                event.shiftKey ||
                event.nativeEvent.isComposing ||
                window.matchMedia("(pointer: coarse)").matches
              )
                return;
              event.preventDefault();
              onSend();
            }}
          />
          <Popover open={emojis} onOpenChange={setEmojis}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Emojis"
                className="absolute right-1.5 bottom-1.5 text-black/50"
              >
                <Smile />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="end"
              collisionPadding={12}
              className="w-76 overflow-hidden p-0"
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                inputRef.current?.focus();
              }}
            >
              <EmojiPanel onPick={insert} />
            </PopoverContent>
          </Popover>
        </div>

        <Button
          type="submit"
          variant="admin-primary"
          size="admin"
          aria-label="Send"
          className="size-10 shrink-0 px-0"
          disabled={reading || (!text.trim() && !picked.length)}
        >
          <SendHorizontal className="size-4" />
        </Button>
      </div>
    </form>
  );
}

export { EmojiPanel };
