"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  CheckCheck,
  Hash,
  MessagesSquare,
  Reply,
  SendHorizontal,
} from "lucide-react";
import { toast } from "sonner";

import { AheadLink } from "@/components/admin/ahead";
import {
  markChatRead,
  sendChannelMessage,
  sendTeamMessage,
} from "@/app/(admin)/chat/actions";
import { sendTaskMessage } from "@/app/(admin)/tasks/actions";
import { useTab } from "@/components/admin/can-change";
import { Face } from "@/components/admin/work/face";
import { ProjectLogo } from "@/components/admin/work/project-logo";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { InboxChat } from "@/data/notifications";
import { PANEL } from "@/lib/admin-ui";
import {
  channelRoom,
  previewText,
  roomHref,
  type ChatDraft,
} from "@/lib/chat/messages";
import { timeAgo } from "@/lib/projects/format";
import { cn } from "@/lib/utils";
import { taskCode } from "@/lib/work/tasks";

const roomOf = (chat: InboxChat) =>
  chat.channelId ? channelRoom(chat.channelId) : (chat.taskId ?? "team");
const sendTo = (chat: InboxChat, draft: ChatDraft) => {
  if (chat.channelId) return sendChannelMessage(chat.channelId, draft);
  return chat.taskId
    ? sendTaskMessage(chat.taskId, draft)
    : sendTeamMessage(draft);
};
const lastOf = (chat: InboxChat) => chat.messages.at(-1)?.id ?? "";

export function MessageInbox({ chats }: { chats: InboxChat[] }) {
  const [replying, setReplying] = useState<InboxChat | null>(null);
  // A chat read somewhere else stays while a reply to it is being written.
  const gone =
    replying && !chats.some((chat) => roomOf(chat) === roomOf(replying));
  const shown = gone ? [replying, ...chats] : chats;
  // Done here already: the last message at that time, by chat. A newer message
  // brings the chat back.
  const [done, setDone] = useState<Record<string, string | null>>({});
  const isDone = (chat: InboxChat) => done[roomOf(chat)] === lastOf(chat);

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
      {shown.some((chat) => !isDone(chat)) ? null : (
        <p className="text-muted-foreground flex items-center gap-2 px-5 pb-5 text-sm">
          <CheckCheck className="size-4" />
          You have read everything.
        </p>
      )}
      {shown.length ? (
        <ul>
          {shown.map((chat) => (
            <Chat
              key={roomOf(chat)}
              chat={chat}
              replying={replying !== null && roomOf(replying) === roomOf(chat)}
              onReply={(on) => setReplying(on ? chat : null)}
              done={isDone(chat)}
              onDone={(on) =>
                setDone((rooms) => ({
                  ...rooms,
                  [roomOf(chat)]: on ? lastOf(chat) : null,
                }))
              }
            />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function Chat({
  chat,
  replying,
  onReply,
  done,
  onDone,
}: {
  chat: InboxChat;
  replying: boolean;
  onReply: (on: boolean) => void;
  done: boolean;
  onDone: (on: boolean) => void;
}) {
  const router = useRouter();
  // A chat with a project is a task chat or a client chat.
  const canWrite = useTab(
    chat.taskId || chat.project ? "projects" : "chat",
  ).change;
  const RoomIcon = chat.channelId ? Hash : MessagesSquare;
  const [text, setText] = useState("");
  const href = chat.number ? `/tasks/${chat.number}` : roomHref(chat.channelId);
  const name = chat.number
    ? `${taskCode(chat.number)} ${chat.title}`
    : chat.title;
  const earlier = chat.unread - chat.messages.length;

  async function markRead() {
    onDone(true);
    const cleared = await markChatRead(roomOf(chat)).catch(() => null);
    if (cleared === null) {
      onDone(false);
      toast.error("That was not marked as read. Try again.");
    } else router.refresh();
  }

  async function send() {
    const body = text.trim();
    if (!body || done) return;
    onDone(true);
    const draft = { body, files: [], replyTo: null };
    const result = await sendTo(chat, draft).catch(() => null);
    if (!result?.ok) {
      onDone(false);
      toast.error(result?.error ?? "The message was not sent. Try again.");
      return;
    }
    toast.success("Reply sent");
    setText("");
    onReply(false);
    await markChatRead(roomOf(chat)).catch(() => 0);
    router.refresh();
  }

  return (
    <li
      hidden={done}
      className="group relative border-t border-black/[0.06] px-5 py-4 transition-colors duration-150 hover:bg-black/[0.02]"
    >
      <div className="flex items-center gap-3">
        <AheadLink
          href={href}
          className="focus-visible:ring-gd-green/40 min-w-0 flex-1 rounded-md outline-none after:absolute after:inset-0 focus-visible:ring-2"
        >
          <span className="flex items-center gap-2">
            {chat.number ? (
              <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                {taskCode(chat.number)}
              </span>
            ) : (
              <RoomIcon className="text-muted-foreground size-4 shrink-0" />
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
        </AheadLink>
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
              onClick={() => onReply(false)}
            >
              Cancel
            </Button>
            <Button type="submit" size="lg" disabled={!text.trim()}>
              <SendHorizontal />
              Send
            </Button>
          </div>
        </form>
      ) : null}
    </li>
  );
}
