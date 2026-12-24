"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import {
  Camera,
  FileText,
  Check,
  Images,
  Mic,
  Paperclip,
  Pencil,
  SendHorizontal,
  Smile,
  X,
} from "lucide-react";

import { FileIcon, PlayMark } from "@/components/admin/chat/chat-files";
import { MentionList, useMentions } from "@/components/admin/chat/mention-list";
import { VoiceRecorder } from "@/components/admin/chat/voice-recorder";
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
import {
  CHAT_FILES_MAX,
  fileKind,
  fileSize,
  opensLarge,
  type ChatMessage,
} from "@/lib/chat/messages";
import type { ChatPerson } from "@/lib/chat/people";
import type { PickedFile } from "@/lib/chat/upload";
import { cn } from "@/lib/utils";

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
  onOpen,
  onRemove,
}: {
  item: PickedFile;
  onOpen: () => void;
  onRemove: () => void;
}) {
  return (
    <li className="relative shrink-0">
      {opensLarge(item.file) ? (
        <button
          type="button"
          aria-label={`Open ${item.file.name}`}
          title="Open large"
          onClick={onOpen}
          className="focus-visible:ring-gd-green/40 bg-gd-dark-background relative block size-20 cursor-zoom-in overflow-hidden rounded-xl outline-none focus-visible:ring-2"
        >
          {fileKind(item.file) === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.url} alt="" className="size-full object-cover" />
          ) : (
            <>
              <video
                muted
                playsInline
                preload="metadata"
                src={`${item.url}#t=0.1`}
                className="size-full object-cover"
              />
              <PlayMark />
            </>
          )}
        </button>
      ) : (
        <div className="flex h-16 w-44 items-center gap-2 rounded-xl bg-white px-3">
          <FileIcon
            file={item.file}
            className="size-4 shrink-0 text-black/55"
          />
          <span className="min-w-0 text-xs">
            <span className="block truncate font-medium">{item.file.name}</span>
            <span className="text-black/55 tabular-nums">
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
  crowd,
  text,
  picked,
  reading,
  replyTo,
  editing,
  onText,
  onFiles,
  onOpen,
  onRemove,
  onCancelReply,
  onCancelEdit,
  onEditLast,
  onSend,
  onVoice,
}: {
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  me: string;
  crowd: ChatPerson[];
  text: string;
  picked: PickedFile[];
  reading: boolean;
  replyTo: ChatMessage | null;
  editing: ChatMessage | null;
  onText: (text: string) => void;
  onFiles: (files: File[]) => void;
  onOpen: (key: string) => void;
  onRemove: (key: string) => void;
  onCancelReply: () => void;
  onCancelEdit: () => void;
  onEditLast: () => void;
  onSend: () => void;
  onVoice: (voice: PickedFile) => void;
}) {
  const media = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const documents = useRef<HTMLInputElement>(null);
  const [emojis, setEmojis] = useState(false);
  const mentions = useMentions({ inputRef, crowd, text, onText });
  const [recording, setRecording] = useState(false);
  const empty = !text.trim() && !picked.length;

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
      className="border-t border-black/[0.06] px-2 pt-2 pb-3 sm:px-4 sm:pt-3 sm:pb-6"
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
      {editing ? (
        <div className="mb-2 flex items-center gap-2 rounded-xl bg-white p-2 text-xs font-semibold">
          <Pencil className="size-3.5 text-black/55" />
          <span className="flex-1">Edit message</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Cancel edit"
            onClick={onCancelEdit}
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
              onOpen={() => onOpen(item.key)}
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

      {recording ? (
        <VoiceRecorder
          onClose={() => setRecording(false)}
          onDone={(voice) => {
            setRecording(false);
            onVoice(voice);
          }}
        />
      ) : null}
      <div
        className={cn("flex items-end gap-1.5 sm:gap-2", recording && "hidden")}
      >
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              aria-label="Attach"
              className={cn("size-12 shrink-0 px-0", editing && "hidden")}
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
          <MentionList mentions={mentions} />
          <Textarea
            ref={inputRef}
            variant="admin"
            aria-label="Message"
            rows={1}
            value={text}
            maxLength={4000}
            placeholder="Write a message"
            className="block field-sizing-content max-h-48 min-h-12 w-full resize-none rounded-2xl border-black/15 py-3 pr-11 text-[15px] leading-6 max-sm:py-2.5 max-sm:text-base pointer-coarse:text-base"
            {...mentions.input}
            onSelect={mentions.look}
            onBlur={mentions.close}
            onChange={(event) => {
              onText(event.target.value);
              mentions.look(event);
            }}
            onPaste={(event) => {
              const files = [...event.clipboardData.files];
              if (!files.length) return;
              event.preventDefault();
              onFiles(files);
            }}
            onKeyDown={(event) => {
              if (mentions.key(event)) return;
              if (event.key === "Escape") {
                if (editing) onCancelEdit();
                else if (replyTo) onCancelReply();
              }
              if (event.key === "ArrowUp" && !text && !picked.length) {
                event.preventDefault();
                onEditLast();
              }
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
                className="absolute right-2 bottom-2 text-black/55"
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

        {/* With files attached the voice goes along with them. */}
        {(empty || picked.length) &&
        picked.length < CHAT_FILES_MAX &&
        !editing &&
        !reading ? (
          <Button
            key="voice"
            type="button"
            variant={empty ? "admin-primary" : "ghost"}
            size="icon"
            aria-label="Record a voice message"
            className="size-12 shrink-0 px-0"
            onClick={() => setRecording(true)}
          >
            <Mic className="size-4" />
          </Button>
        ) : null}
        {empty && !editing && !reading ? null : (
          <Button
            key="send"
            type="submit"
            variant="admin-primary"
            size="icon"
            aria-label={editing ? "Save" : "Send"}
            className="size-12 shrink-0 px-0"
            disabled={reading || (empty && !editing?.files.length)}
          >
            {editing ? (
              <Check className="size-4" />
            ) : (
              <SendHorizontal className="size-4" />
            )}
          </Button>
        )}
      </div>
    </form>
  );
}

export { EmojiPanel };
