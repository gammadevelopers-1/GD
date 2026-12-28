"use client";

import { memo, useCallback, useEffect, useRef } from "react";
import {
  Ban,
  Copy,
  Download,
  EllipsisVertical,
  Info,
  Pencil,
  Plus,
  Reply,
  SmilePlus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { Marked } from "@/components/admin/marked";
import { ChatFiles, type OpenImages } from "@/components/admin/chat/chat-files";
import { SeenTicks, type SeenState } from "@/components/admin/chat/seen-by";
import { Face } from "@/components/admin/work/face";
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
  isVoice,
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
  edit: (message: ChatMessage) => void;
  react: (id: string, emoji: string) => void;
  showReactions: (id: string) => void;
  info: (id: string) => void;
  moreEmojis: (id: string) => void;
  remove: (id: string) => void;
  openImages: (open: OpenImages) => void;
  jumpTo: (id: string) => void;
};

const SWIPE = 56;

function SwipeRow({
  onSwipe,
  className,
  children,
}: {
  onSwipe: () => void;
  className: string;
  children: React.ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const hint = useRef<HTMLSpanElement>(null);
  const start = useRef<{ x: number; y: number; on: boolean } | null>(null);
  const moved = useRef(0);

  const swiped = useRef(onSwipe);

  useEffect(() => {
    swiped.current = onSwipe;
  }, [onSwipe]);

  const show = useCallback((distance: number, glide: boolean) => {
    moved.current = distance;
    if (row.current) {
      row.current.style.transition = glide ? "transform 150ms" : "none";
      row.current.style.transform = distance ? `translateX(${distance}px)` : "";
    }
    if (hint.current)
      hint.current.style.opacity = String(Math.min(1, distance / SWIPE));
  }, []);

  // Two fingers to the right on a trackpad.
  useEffect(() => {
    const target = row.current;
    if (!target) return;
    let total = 0;
    let done = false;
    let rest = 0;
    const onWheel = (event: WheelEvent) => {
      const across = Math.abs(event.deltaX) > Math.abs(event.deltaY) * 1.5;
      if (event.ctrlKey || event.shiftKey || (!across && !total)) return;
      if (!total && event.deltaX >= 0) return;
      event.preventDefault();
      window.clearTimeout(rest);
      rest = window.setTimeout(() => {
        total = 0;
        done = false;
        show(0, true);
      }, 160);
      if (done) return;
      total = Math.max(0, total - event.deltaX);
      show(Math.min(80, total), false);
      if (total < SWIPE + 14) return;
      done = true;
      show(0, true);
      swiped.current();
    };
    target.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.clearTimeout(rest);
      target.removeEventListener("wheel", onWheel);
    };
  }, [show]);

  return (
    <div
      ref={row}
      className={className}
      onTouchStart={(event) => {
        const touch = event.touches[0];
        const target = event.target as HTMLElement;
        const skip =
          event.touches.length > 1 ||
          touch.clientX < 24 ||
          target.closest("[data-no-swipe], video, audio");
        start.current = skip
          ? null
          : { x: touch.clientX, y: touch.clientY, on: false };
      }}
      onTouchMove={(event) => {
        const from = start.current;
        if (!from) return;
        const x = event.touches[0].clientX - from.x;
        const y = Math.abs(event.touches[0].clientY - from.y);
        if (!from.on) {
          if (y > 10 || x < -10) start.current = null;
          if (x < 12 || y > x) return;
          from.on = true;
        }
        show(Math.min(80, Math.max(0, x - 12)), false);
      }}
      onTouchEnd={() => {
        const far = Boolean(start.current?.on) && moved.current >= SWIPE;
        start.current = null;
        if (moved.current) show(0, true);
        if (!far) return;
        navigator.vibrate?.(10);
        onSwipe();
      }}
      onTouchCancel={() => {
        start.current = null;
        if (moved.current) show(0, true);
      }}
    >
      <span
        ref={hint}
        aria-hidden
        className="absolute top-1/2 -left-10 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-white text-black/60 opacity-0 shadow-xs"
      >
        <Reply className="size-3.5" />
      </span>
      {children}
    </div>
  );
}

function Linked({
  text,
  names,
  find,
}: {
  text: string;
  names: RegExp;
  find: string;
}) {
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
            <Marked text={part} words={find} />
          </a>
        ) : (
          part.split(names).map((piece, at) =>
            at % 2 ? (
              <span
                key={`${index}-${at}`}
                className="text-gd-green-deep bg-gd-green/14 rounded px-0.5 font-medium"
              >
                <Marked text={piece} words={find} />
              </span>
            ) : (
              <span key={`${index}-${at}`}>
                <Marked text={piece} words={find} />
              </span>
            ),
          )
        );
      })}
    </>
  );
}

// A change someone made to the task, shown as a quiet line in the middle:
// "Ghulam changed the status from To do to Done · 12:05".
export function UpdateLine({
  message,
  me,
  photo,
  time,
}: {
  message: ChatMessage;
  me: string;
  photo?: string | null;
  time: string;
}) {
  const who = message.authorId === me ? "You" : message.authorName;
  const cut =
    message.activity === "links" || message.activity === "video"
      ? message.body.indexOf(": ")
      : -1;
  const words = cut > 0 ? message.body.slice(0, cut + 1) : message.body;
  const rest = cut > 0 ? message.body.slice(cut + 2) : "";
  // "Title (https://...)" shows the title, linked; a bare link shows itself.
  const titled = rest.match(/^([\s\S]+) \((https?:\/\/\S+)\)$/);
  const link = titled ? titled[1] : rest;
  const href = titled ? safeHref(titled[2]) : rest ? safeHref(rest) : null;
  return (
    <p className="text-muted-foreground mx-auto max-w-[92%] px-2 py-1 text-center text-xs leading-5 break-words">
      <Face
        name={message.authorName}
        photo={photo}
        className="mr-1.5 inline-flex align-middle data-[size=sm]:size-5"
      />
      <span className="text-foreground font-medium">{who}</span> {words}
      {link ? (
        <>
          {" "}
          {href ? (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              title={titled ? titled[2] : undefined}
              className={`${titled ? "break-words" : "break-all"} text-blue-800 underline decoration-blue-800/30 underline-offset-2 hover:decoration-blue-800`}
            >
              {link}
            </a>
          ) : (
            <span className="break-all">{link}</span>
          )}
        </>
      ) : null}
      <span className="ml-1.5 tabular-nums opacity-70">{time}</span>
    </p>
  );
}

export function Quote({ quote, me }: { quote: ChatQuote; me: string }) {
  return (
    <span className="border-gd-green-edge block min-w-32 border-l-2 pl-2 text-left text-xs">
      <span className="block truncate font-semibold">
        {quote.authorId === me ? "You" : quote.authorName}
      </span>
      <span className="line-clamp-2 break-words text-black/55">
        {quote.deleted ? "This message was deleted" : previewText(quote)}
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
  onShow,
}: {
  message: ChatMessage;
  me: string;
  onReact: MessageActions["react"];
  onShow: MessageActions["showReactions"];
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
                onClick={() =>
                  window.matchMedia("(pointer: coarse)").matches
                    ? onShow(message.id)
                    : onReact(message.id, emoji)
                }
                className={cn(
                  "flex h-6 items-center gap-1 rounded-full border px-2 text-xs tabular-nums pointer-coarse:h-7",
                  mine
                    ? "border-gd-green-edge/40 bg-gd-green/14"
                    : "border-black/10 bg-white",
                )}
              >
                <span className="text-sm leading-none">{emoji}</span>
                {people.length > 1 ? people.length : null}
              </button>
            </TooltipTrigger>
            <TooltipContent className="flex-col items-start gap-1">
              {people.map((person) => (
                <span key={person.id}>
                  {emoji} {person.id === me ? "You" : person.name}
                </span>
              ))}
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}

export const MessageBubble = memo(function MessageBubble({
  message,
  quote,
  names,
  me,
  canDelete,
  canWrite,
  flash,
  find,
  seen,
  actions,
}: {
  message: Shown;
  quote: ChatQuote | null;
  names: RegExp;
  me: string;
  canDelete: boolean;
  canWrite: boolean;
  flash: boolean;
  find: string;
  // Only on your own messages.
  seen: SeenState | null;
  actions: MessageActions;
}) {
  const mine = message.authorId === me;

  if (message.deleted)
    return (
      <p className="flex items-center gap-1.5 rounded-2xl border border-black/[0.07] px-3 py-2 text-[13px] text-black/55 italic">
        <Ban className="size-3.5" />
        {message.deletedBy?.id === me || (!message.deletedBy && mine)
          ? "You deleted this message"
          : `This message was deleted by ${message.deletedBy?.name ?? message.authorName}`}
      </p>
    );

  const big = !quote && !message.files.length && isBigEmoji(message.body);
  const items = [
    canWrite && {
      label: "Reply",
      icon: Reply,
      run: () => actions.reply(message),
    },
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
    {
      label: "Info",
      icon: Info,
      run: () => actions.info(message.id),
    },
    canWrite &&
      mine &&
      !message.files.some(isVoice) && {
        label: "Edit",
        icon: Pencil,
        run: () => actions.edit(message),
      },
    message.files.length && {
      label: message.files.length > 1 ? "Download all" : "Download",
      icon: Download,
      run: () => downloadAll(message),
    },
    canWrite &&
      canDelete && {
        label: "Delete",
        icon: Trash2,
        danger: true,
        run: () => actions.remove(message.id),
      },
  ].filter((item) => typeof item === "object");

  const ticks =
    seen && !message.sending ? (
      <SeenTicks
        state={seen}
        onOpen={() => actions.info(message.id)}
        className={
          message.body && !big
            ? "float-right mt-1.5 -mr-1 -mb-0.5 ml-2"
            : "mt-1 ml-auto block"
        }
      />
    ) : null;

  const bubble = (
    <div
      className={cn(
        "text-foreground min-w-0 rounded-2xl text-[13.5px] leading-[1.45] break-words transition-shadow duration-300 pointer-coarse:text-[15px]",
        big
          ? "text-4xl leading-tight"
          : [
              "border",
              message.files.length ? "p-1.5" : "px-3 py-2",
              mine
                ? "border-gd-green-edge/25 bg-gd-green/14"
                : "border-black/[0.06] bg-white shadow-sm",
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
          <Linked text={message.body} names={names} find={find} />
          {message.edited ? (
            <span className="ml-1.5 text-[11px] text-black/55">
              {mine ? "Edited by you" : `Edited by ${message.authorName}`}
            </span>
          ) : null}
          {big ? null : ticks}
        </p>
      ) : null}
      {message.body && !big ? null : ticks}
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
    <SwipeRow
      onSwipe={() => canWrite && actions.reply(message)}
      className={cn(
        "group/message relative flex w-full touch-pan-y items-center gap-1",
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
            {canWrite ? (
              <>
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
              </>
            ) : null}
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
          <Reactions
            message={message}
            me={me}
            onReact={canWrite ? actions.react : actions.showReactions}
            onShow={actions.showReactions}
          />
        ) : null}
      </div>

      <div className="flex shrink-0 text-black/55 opacity-0 transition-opacity duration-150 group-focus-within/message:opacity-100 group-hover/message:opacity-100 has-aria-expanded:opacity-100 pointer-coarse:hidden">
        {canWrite ? (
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
        ) : null}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Who has seen it"
          title="Info"
          onClick={() => actions.info(message.id)}
        >
          <Info />
        </Button>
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
    </SwipeRow>
  );
});
