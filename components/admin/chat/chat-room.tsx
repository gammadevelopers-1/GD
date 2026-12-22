"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { SendHorizontal } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { safeHref, type TaskMessage } from "@/lib/work/tasks";

type SendResult =
  { ok: true; data: { message: TaskMessage } } | { ok: false; error: string };

type Shown = TaskMessage & { sending?: boolean };

const POLL_MS = 4000;
const ZONE = "Asia/Karachi";

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: ZONE,
});
const dayFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: ZONE,
});
const dayKeyFormat = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE });

function merge(list: Shown[], incoming: TaskMessage[]) {
  const seen = new Set(list.map((item) => item.id));
  const added = incoming.filter((item) => !seen.has(item.id));
  if (!added.length) return list;
  const saved = [...list.filter((item) => !item.sending), ...added].sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
  );
  return [...saved, ...list.filter((item) => item.sending)];
}

function lastSaved(list: Shown[]) {
  for (let index = list.length - 1; index >= 0; index -= 1)
    if (!list[index].sending) return list[index];
  return null;
}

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

// load, markRead and loadEarlier must keep the same identity between renders.
export function ChatRoom({
  title,
  heading: Heading = "h2",
  people,
  me,
  open = true,
  locked,
  initial,
  hasEarlier = false,
  load,
  loadEarlier,
  sendMessage,
  markRead,
  className,
}: {
  title: string;
  heading?: "h1" | "h2";
  people: React.ReactNode;
  me: string;
  open?: boolean;
  locked?: React.ReactNode;
  initial: TaskMessage[];
  hasEarlier?: boolean;
  load: (since: string | null) => Promise<TaskMessage[]>;
  loadEarlier?: (
    before: string,
  ) => Promise<{ messages: TaskMessage[]; hasEarlier: boolean }>;
  sendMessage: (body: string) => Promise<SendResult>;
  markRead: () => Promise<number>;
  className?: string;
}) {
  const router = useRouter();
  const [messages, setMessages] = useState<Shown[]>(initial);
  const [text, setText] = useState("");
  const [more, setMore] = useState(hasEarlier);
  const [loadingEarlier, startEarlier] = useTransition();
  const keepFrom = useRef<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const sinceRef = useRef<string | null>(lastSaved(initial)?.createdAt ?? null);

  const [lastInitial, setLastInitial] = useState(initial);
  if (lastInitial !== initial) {
    setLastInitial(initial);
    setMessages((list) => merge(list, initial));
  }

  useLayoutEffect(() => {
    sinceRef.current = lastSaved(messages)?.createdAt ?? null;
    const list = listRef.current;
    if (list && keepFrom.current !== null) {
      list.scrollTop = list.scrollHeight - keepFrom.current;
      keepFrom.current = null;
    } else if (list && atBottom.current) list.scrollTop = list.scrollHeight;
  }, [messages]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    let busy = false;

    const check = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const fresh = await load(sinceRef.current);
        if (live && fresh.length) setMessages((list) => merge(list, fresh));
      } catch {
        return;
      } finally {
        busy = false;
      }
    };
    const onNews = (event: MessageEvent) => {
      if (event.data?.type === "news") void check();
    };

    const timer = window.setInterval(check, POLL_MS);
    document.addEventListener("visibilitychange", check);
    navigator.serviceWorker?.addEventListener("message", onNews);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      navigator.serviceWorker?.removeEventListener("message", onNews);
    };
  }, [open, load]);

  const lastFromOthers = [...messages]
    .reverse()
    .find((item) => item.authorId !== me && !item.sending)?.id;

  useEffect(() => {
    if (!open) return;
    const read = async () => {
      if (document.hidden) return;
      const cleared = await markRead().catch(() => 0);
      if (cleared) router.refresh();
    };
    void read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [open, markRead, lastFromOthers, router]);

  function showEarlier() {
    const first = messages.find((item) => !item.sending);
    if (!first || !loadEarlier) return;
    startEarlier(async () => {
      try {
        const older = await loadEarlier(first.createdAt);
        const list = listRef.current;
        atBottom.current = false;
        if (list && older.messages.length)
          keepFrom.current = list.scrollHeight - list.scrollTop;
        setMore(older.hasEarlier);
        setMessages((now) => merge(now, older.messages));
      } catch {
        toast.error("Older messages did not load. Try again.");
      }
    });
  }

  function send() {
    const body = text.trim();
    if (!body) return;
    if (body.length > 4000) {
      toast.error("That message is too long.");
      return;
    }
    const temp: Shown = {
      id: `sending-${Date.now()}`,
      authorId: me,
      authorName: "You",
      body,
      createdAt: new Date().toISOString(),
      sending: true,
    };
    atBottom.current = true;
    setMessages((list) => [...list, temp]);
    setText("");

    const failed = (error: string) => {
      setMessages((list) => list.filter((item) => item.id !== temp.id));
      setText((current) => current || body);
      toast.error(error);
    };
    sendMessage(body)
      .then((result) => {
        if (!result.ok) return failed(result.error);
        setMessages((list) =>
          merge(
            list.filter((item) => item.id !== temp.id),
            [result.data.message],
          ),
        );
      })
      .catch(() => failed("The message was not sent. Try again."));
  }

  return (
    <section
      className={cn(
        "bg-muted flex min-h-0 flex-col overflow-hidden rounded-2xl",
        className,
      )}
    >
      <header className="flex items-center gap-3 border-b border-black/[0.06] px-4 py-3">
        <Heading className="text-[15px] font-semibold">{title}</Heading>
        <div className="ml-auto flex min-w-0 items-center gap-2">{people}</div>
      </header>

      {open ? (
        <>
          <div
            ref={listRef}
            onScroll={(event) => {
              const list = event.currentTarget;
              atBottom.current =
                list.scrollHeight - list.scrollTop - list.clientHeight < 80;
            }}
            className="min-h-0 flex-1 space-y-1 overflow-y-auto px-4 py-4"
          >
            {more ? (
              <div className="flex justify-center pb-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={loadingEarlier}
                  onClick={showEarlier}
                >
                  {loadingEarlier ? <Spinner /> : null}
                  Show earlier messages
                </Button>
              </div>
            ) : null}
            {messages.length ? (
              messages.map((message, index) => {
                const before = messages[index - 1];
                const mine = message.authorId === me;
                const day = dayKeyFormat.format(new Date(message.createdAt));
                const newDay =
                  !before ||
                  dayKeyFormat.format(new Date(before.createdAt)) !== day;
                const newAuthor =
                  newDay ||
                  before.authorId !== message.authorId ||
                  Date.parse(message.createdAt) - Date.parse(before.createdAt) >
                    5 * 60_000;
                return (
                  <div key={message.id}>
                    {newDay ? (
                      <p className="text-muted-foreground py-3 text-center text-xs">
                        {dayFormat.format(new Date(message.createdAt))}
                      </p>
                    ) : null}
                    <div
                      className={cn(
                        "flex flex-col",
                        mine ? "items-end" : "items-start",
                        newAuthor && !newDay && "pt-2",
                      )}
                    >
                      {newAuthor ? (
                        <span className="mb-1 px-1 text-[11px] text-black/45">
                          {mine ? "You" : message.authorName}
                          <span className="ml-1.5 tabular-nums">
                            {timeFormat.format(new Date(message.createdAt))}
                          </span>
                        </span>
                      ) : null}
                      <div
                        className={cn(
                          "max-w-[85%] rounded-2xl border px-3 py-2 text-[13.5px] leading-[1.45] break-words whitespace-pre-wrap text-[#14171a]",
                          mine
                            ? "border-gd-green-edge/25 bg-gd-green/14"
                            : "border-transparent bg-white shadow-xs",
                          message.sending && "opacity-60",
                        )}
                      >
                        <Linked text={message.body} />
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="grid h-full place-items-center text-xs text-black/40">
                No messages yet
              </p>
            )}
          </div>

          <form
            className="flex items-end gap-2 border-t border-black/[0.06] p-3"
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            <Textarea
              variant="admin"
              aria-label="Message"
              rows={1}
              value={text}
              maxLength={4000}
              placeholder="Write a message"
              className="field-sizing-content max-h-40 min-h-10 resize-none py-2.5"
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key !== "Enter" ||
                  event.shiftKey ||
                  event.nativeEvent.isComposing ||
                  window.matchMedia("(pointer: coarse)").matches
                )
                  return;
                event.preventDefault();
                send();
              }}
            />
            <Button
              type="submit"
              variant="admin-primary"
              size="admin"
              aria-label="Send"
              className="size-10 shrink-0 px-0"
              disabled={!text.trim()}
            >
              <SendHorizontal className="size-4" />
            </Button>
          </form>
        </>
      ) : (
        locked
      )}
    </section>
  );
}
