"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  ArrowUpRight,
  Check,
  CheckCheck,
  MessagesSquare,
  Reply,
  SendHorizontal,
} from "lucide-react";
import { toast } from "sonner";

import { markChatRead, sendTeamMessage } from "@/app/(admin)/chat/actions";
import { sendTaskMessage } from "@/app/(admin)/tasks/actions";
import { useTab } from "@/components/admin/can-change";
import { Face } from "@/components/admin/work/face";
import { ProjectLogo } from "@/components/admin/work/project-logo";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { InboxChat } from "@/data/notifications";
import { PANEL } from "@/lib/admin-ui";
import { previewText } from "@/lib/chat/messages";
import { timeAgo } from "@/lib/projects/format";
import { cn } from "@/lib/utils";
import { taskCode } from "@/lib/work/tasks";

const roomOf = (chat: InboxChat) => chat.taskId ?? "team";

export function MessageInbox({ chats }: { chats: InboxChat[] }) {
  const [replying, setReplying] = useState<InboxChat | null>(null);
  // A chat read somewhere else stays while a reply to it is being written.
  const gone =
    replying && !chats.some((chat) => roomOf(chat) === roomOf(replying));
  const shown = gone ? [replying, ...chats] : chats;

  return (
    <section
      aria-labelledby="new-messages"
      className={cn(PANEL, "overflow-hidden rounded-2xl")}
    >
      <h2
        id="new-messages"
        className="px-5 pt-5 pb-3 text-base font-semibold tracking-[-0.01em]"
      >
        New messages
      </h2>
      {shown.length ? (
        <ul>
          {shown.map((chat) => (
            <Chat
              key={roomOf(chat)}
              chat={chat}
              replying={replying !== null && roomOf(replying) === roomOf(chat)}
              onReply={(on) => setReplying(on ? chat : null)}
            />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground flex items-center gap-2 px-5 pb-5 text-sm">
          <CheckCheck className="size-4" />
          You have read everything.
        </p>
      )}
    </section>
  );
}

function Chat({
  chat,
  replying,
  onReply,
}: {
  chat: InboxChat;
  replying: boolean;
  onReply: (on: boolean) => void;
}) {
  const router = useRouter();
  const canWrite = useTab(chat.taskId ? "projects" : "chat").change;
  const [text, setText] = useState("");
  const [sending, startSending] = useTransition();
  const [reading, startReading] = useTransition();
  const href = chat.number ? `/tasks/${chat.number}` : "/chat";
  const name = chat.number
    ? `${taskCode(chat.number)} ${chat.title}`
    : chat.title;
  const earlier = chat.unread - chat.messages.length;

  function markRead() {
    startReading(async () => {
      await markChatRead(roomOf(chat)).catch(() => 0);
      router.refresh();
    });
  }

  function send() {
    const body = text.trim();
    if (!body || sending) return;
    startSending(async () => {
      const draft = { body, files: [], replyTo: null };
      const result = await (
        chat.taskId
          ? sendTaskMessage(chat.taskId, draft)
          : sendTeamMessage(draft)
      ).catch(() => null);
      if (!result?.ok) {
        toast.error(result?.error ?? "The message was not sent. Try again.");
        return;
      }
      await markChatRead(roomOf(chat)).catch(() => 0);
      toast.success("Reply sent");
      setText("");
      onReply(false);
      router.refresh();
    });
  }

  return (
    <li
      className={cn(
        "group relative border-t border-black/[0.06] px-5 py-4 transition-colors duration-150 hover:bg-black/[0.02]",
        reading && "opacity-50",
      )}
    >
      <div className="flex items-center gap-3">
        <Link
          href={href}
          className="focus-visible:ring-gd-green/40 min-w-0 flex-1 rounded-md outline-none after:absolute after:inset-0 focus-visible:ring-2"
        >
          <span className="flex items-center gap-2">
            {chat.number ? (
              <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                {taskCode(chat.number)}
              </span>
            ) : (
              <MessagesSquare className="text-muted-foreground size-4 shrink-0" />
            )}
            <span className="truncate text-sm font-semibold">{chat.title}</span>
            <span className="bg-brand text-gd-ink grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-[11px] leading-none font-semibold tabular-nums">
              {chat.unread}
              <span className="sr-only"> new</span>
            </span>
          </span>
          {chat.project ? (
            <span className="text-muted-foreground mt-0.5 flex items-center gap-1.5 text-[13px]">
              <ProjectLogo
                name={chat.project}
                logo={chat.logo}
                logoDark={chat.logoDark}
                size="xs"
              />
              <span className="truncate">{chat.project}</span>
            </span>
          ) : null}
        </Link>
        <div className="relative z-10 flex shrink-0 items-center gap-1">
          {canWrite && !replying ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Reply in ${name}`}
              onClick={() => onReply(true)}
            >
              <Reply />
              Reply
            </Button>
          ) : null}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Mark ${name} as read`}
                disabled={reading}
                onClick={markRead}
              >
                <Check />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Mark as read</TooltipContent>
          </Tooltip>
          <ArrowUpRight
            aria-hidden
            className="text-muted-foreground size-4 max-sm:hidden"
          />
        </div>
      </div>

      <ul className="mt-3 space-y-2.5">
        {earlier > 0 ? (
          <li className="text-muted-foreground pl-9.5 text-xs">
            {earlier} earlier
          </li>
        ) : null}
        {chat.messages.map((message) => (
          <li key={message.id} className="flex items-start gap-2.5">
            <Face big name={message.authorName} photo={message.photo} />
            <div className="min-w-0 flex-1 text-[13px] leading-5">
              <p className="flex items-baseline gap-2">
                <span className="truncate font-medium">
                  {message.authorName}
                </span>
                <span
                  suppressHydrationWarning
                  className="text-muted-foreground shrink-0 text-xs tabular-nums"
                >
                  {timeAgo(message.createdAt)}
                </span>
              </p>
              <p className="line-clamp-3 break-words whitespace-pre-line">
                {previewText(message)}
              </p>
            </div>
          </li>
        ))}
      </ul>

      {replying ? (
        <form
          className="relative z-10 mt-3 sm:pl-9.5"
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <Textarea
            autoFocus
            rows={2}
            value={text}
            maxLength={4000}
            disabled={sending}
            aria-label={`Reply in ${name}`}
            placeholder="Write a reply"
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") onReply(false);
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing &&
                !window.matchMedia("(pointer: coarse)").matches
              ) {
                event.preventDefault();
                send();
              }
            }}
            className="max-h-40 min-h-16 bg-white"
          />
          <div className="mt-2 flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="lg"
              disabled={sending}
              onClick={() => onReply(false)}
            >
              Cancel
            </Button>
            <Button type="submit" size="lg" disabled={sending || !text.trim()}>
              {sending ? <Spinner /> : <SendHorizontal />}
              Send
            </Button>
          </div>
        </form>
      ) : null}
    </li>
  );
}
