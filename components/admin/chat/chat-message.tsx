"use client";

import { memo } from "react";
import {
  Ban,
  Copy,
  Download,
  EllipsisVertical,
  Plus,
  Reply,
  SmilePlus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { ChatFiles, type OpenImages } from "@/components/admin/chat/chat-files";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  fileUrl,
  isBigEmoji,
  previewText,
  QUICK_EMOJIS,
  type ChatMessage,
  type ChatQuote,
} from "@/lib/chat/messages";
import { cn } from "@/lib/utils";
import { safeHref } from "@/lib/work/tasks";

export type Shown = ChatMessage & { sending?: boolean; progress?: number };

export type MessageActions = {
  reply: (message: ChatMessage) => void;
  react: (id: string, emoji: string) => void;
  moreEmojis: (id: string) => void;
  remove: (id: string) => void;
  openImages: (open: OpenImages) => void;
  jumpTo: (id: string) => void;
};

function Linked({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <>
      {parts.map((part, index) => {
        const href = index % 2 ? safeHref(part) : null;
        return href ? (
          <a
            key={index}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all text-blue-800 underline decoration-blue-800/30 underline-offset-2 hover:decoration-blue-800"
          >
            {part}
          </a>
        ) : (
          <span key={index}>{part}</span>
        );
      })}
    </>
  );
}

export function Quote({ quote, me }: { quote: ChatQuote; me: string }) {
  return (
    <span className="border-gd-green-edge block min-w-32 border-l-2 pl-2 text-left text-xs">
      <span className="block truncate font-semibold">
        {quote.authorId === me ? "You" : quote.authorName}
      </span>
      <span className="line-clamp-2 break-words text-black/55">
        {quote.deleted ? "Message deleted" : previewText(quote)}
      </span>
    </span>
  );
}

function downloadAll(message: ChatMessage) {
  message.files.forEach((file, index) =>
    window.setTimeout(() => {
      const link = document.createElement("a");
      link.href = fileUrl(file, true);
      link.click();
    }, index * 600),
  );
}

function Reactions({
  message,
  me,
  onReact,
}: {
  message: ChatMessage;
  me: string;
  onReact: MessageActions["react"];
}) {
  const groups = new Map<string, ChatMessage["reactions"]>();
  for (const item of message.reactions)
    groups.set(item.emoji, [...(groups.get(item.emoji) ?? []), item]);
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {[...groups].map(([emoji, people]) => {
        const mine = people.some((person) => person.id === me);
        const names = people
          .map((person) => (person.id === me ? "You" : person.name))
          .join(", ");
        return (
          <Tooltip key={emoji}>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-pressed={mine}
                aria-label={`${emoji} ${names}`}
                onClick={() => onReact(message.id, emoji)}
                className={cn(
                  "flex h-6 items-center gap-1 rounded-full border px-2 text-xs tabular-nums",
                  mine
                    ? "border-gd-green-edge/40 bg-gd-green/14"
                    : "border-black/10 bg-white",
                )}
              >
                <span className="text-sm leading-none">{emoji}</span>
                {people.length > 1 ? people.length : null}
              </button>
            </TooltipTrigger>
            <TooltipContent>{names}</TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}

export const MessageBubble = memo(function MessageBubble({
  message,
  quote,
  me,
  canDelete,
  flash,
  actions,
}: {
  message: Shown;
  quote: ChatQuote | null;
  me: string;
  canDelete: boolean;
  flash: boolean;
  actions: MessageActions;
}) {
  const mine = message.authorId === me;

  if (message.deleted)
    return (
      <p className="flex items-center gap-1.5 rounded-2xl border border-black/[0.07] px-3 py-2 text-[13px] text-black/45 italic">
        <Ban className="size-3.5" />
        {mine ? "You deleted this message" : "Message deleted"}
      </p>
    );

  const big = !quote && !message.files.length && isBigEmoji(message.body);
  const items = [
    { label: "Reply", icon: Reply, run: () => actions.reply(message) },
    message.body && {
      label: "Copy",
      icon: Copy,
      run: () =>
        navigator.clipboard
          .writeText(message.body)
          .then(() => toast.success("Copied", { position: "top-center" }))
          .catch(() =>
            toast.error("Could not copy.", { position: "top-center" }),
          ),
    },
    message.files.length && {
      label: message.files.length > 1 ? "Download all" : "Download",
      icon: Download,
      run: () => downloadAll(message),
    },
    canDelete && {
      label: "Delete",
      icon: Trash2,
      danger: true,
      run: () => actions.remove(message.id),
    },
  ].filter((item) => typeof item === "object");

  const bubble = (
    <div
      className={cn(
        "min-w-0 rounded-2xl text-[13.5px] leading-[1.45] break-words text-[#14171a] transition-shadow duration-300",
        big
          ? "text-4xl leading-tight"
          : [
              "border",
              message.files.length ? "p-1.5" : "px-3 py-2",
              mine
                ? "border-gd-green-edge/25 bg-gd-green/14"
                : "border-transparent bg-white shadow-xs",
            ],
        message.sending && "opacity-60",
        flash && "ring-gd-green-edge/50 ring-2",
      )}
    >
      {quote ? (
        <button
          type="button"
          onClick={() => actions.jumpTo(quote.id)}
          className="mb-1.5 block w-full rounded-lg bg-black/[0.04] p-1.5"
        >
          <Quote quote={quote} me={me} />
        </button>
      ) : null}
      {message.files.length ? (
        <ChatFiles files={message.files} onOpen={actions.openImages} />
      ) : null}
      {message.body ? (
        <p
          className={cn(
            "whitespace-pre-wrap",
            message.files.length > 0 && "max-w-72 px-1.5 pt-1.5 pb-0.5",
          )}
        >
          <Linked text={message.body} />
        </p>
      ) : null}
      {message.sending && message.files.length ? (
        <Progress
          aria-label="Sending"
          value={message.progress ?? 0}
          className="mt-1.5 h-1"
        />
      ) : null}
    </div>
  );

  if (message.sending) return <div className="max-w-[85%]">{bubble}</div>;

  return (
    <div
      className={cn(
        "group/message flex max-w-full items-center gap-1",
        mine && "flex-row-reverse",
      )}
    >
      <div
        className={cn(
          "flex max-w-[85%] min-w-0 flex-col",
          mine ? "items-end" : "items-start",
        )}
      >
        <ContextMenu>
          <ContextMenuTrigger className="max-w-full pointer-fine:select-text">
            {bubble}
          </ContextMenuTrigger>
          <ContextMenuContent className="min-w-52">
            <div className="flex items-center">
              {QUICK_EMOJIS.map((emoji) => (
                <ContextMenuItem
                  key={emoji}
                  aria-label={`React ${emoji}`}
                  onSelect={() => actions.react(message.id, emoji)}
                  className="size-9 justify-center p-0 text-xl"
                >
                  {emoji}
                </ContextMenuItem>
              ))}
              <ContextMenuItem
                aria-label="More emojis"
                onSelect={() => actions.moreEmojis(message.id)}
                className="size-9 justify-center p-0"
              >
                <Plus />
              </ContextMenuItem>
            </div>
            <ContextMenuSeparator />
            {items.map((item) => (
              <ContextMenuItem
                key={item.label}
                variant={"danger" in item ? "destructive" : "default"}
                onSelect={item.run}
                className="py-1.5"
              >
                <item.icon />
                {item.label}
              </ContextMenuItem>
            ))}
          </ContextMenuContent>
        </ContextMenu>
        {message.reactions.length ? (
          <Reactions message={message} me={me} onReact={actions.react} />
        ) : null}
      </div>

      <div className="flex shrink-0 text-black/45 opacity-0 transition-opacity duration-150 group-focus-within/message:opacity-100 group-hover/message:opacity-100 has-data-[state=open]:opacity-100 pointer-coarse:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="React">
              <SmilePlus />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="center" className="flex w-auto min-w-0">
            {QUICK_EMOJIS.map((emoji) => (
              <DropdownMenuItem
                key={emoji}
                aria-label={`React ${emoji}`}
                onSelect={() => actions.react(message.id, emoji)}
                className="size-9 justify-center p-0 text-xl"
              >
                {emoji}
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem
              aria-label="More emojis"
              onSelect={() => actions.moreEmojis(message.id)}
              className="size-9 justify-center p-0"
            >
              <Plus />
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="More">
              <EllipsisVertical />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {items.map((item) => (
              <DropdownMenuItem
                key={item.label}
                variant={"danger" in item ? "destructive" : "default"}
                onSelect={item.run}
              >
                <item.icon />
                {item.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
});
