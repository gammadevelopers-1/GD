"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ChevronDown, ChevronUp, Paperclip, X } from "lucide-react";
import { toast } from "sonner";

import {
  deleteChatMessage,
  editChatMessage,
  reactToMessage,
  startChatUpload,
} from "@/app/(admin)/chat/actions";
import { useCanChange } from "@/components/admin/can-change";
import { PageScope } from "@/components/admin/page-scope";
import {
  ChatComposer,
  EmojiPanel,
} from "@/components/admin/chat/chat-composer";
import {
  ImageViewer,
  type OpenImages,
} from "@/components/admin/chat/chat-files";
import {
  MessageBubble,
  UpdateLine,
  type MessageActions,
  type Shown,
} from "@/components/admin/chat/chat-message";
import {
  MessageInfo,
  readUpTo,
  seenState,
} from "@/components/admin/chat/seen-by";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Face } from "@/components/admin/work/face";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import {
  CHAT_FILES_MAX,
  opensLarge,
  type ChatDraft,
  type ChatFile,
  type ChatMessage,
  type ChatRoomId,
} from "@/lib/chat/messages";
import { mentionPattern, type ChatPerson } from "@/lib/chat/people";
import { pickFile, putFile, type PickedFile } from "@/lib/chat/upload";
import { matchedText } from "@/lib/chat/search";
import { tooBigText, UPLOAD_MAX } from "@/lib/files/limit";
import type { SearchScope } from "@/lib/hooks/use-search-scope";
import { useChatPeople } from "@/lib/hooks/use-presence";
import { cn } from "@/lib/utils";

type SendResult =
  { ok: true; data: { message: ChatMessage } } | { ok: false; error: string };

const NOBODY: ChatPerson[] = [];
const POLL_MS = 4000;
// Messages shown above a match that was not on screen yet.
const BEFORE_MATCH = 20;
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

const whenSent = (at?: string) =>
  at
    ? `${dayFormat.format(new Date(at))}, ${timeFormat.format(new Date(at))}`
    : "";

function merge(list: Shown[], incoming: ChatMessage[], older = false) {
  const saved = new Map<string, Shown>();
  for (const item of list) if (!item.sending) saved.set(item.id, item);
  const first = [...saved.values()][0];
  let changed = false;
  for (const item of incoming) {
    const known = saved.get(item.id);
    if (known?.changedAt === item.changedAt) continue;
    if (
      !known &&
      !older &&
      first &&
      Date.parse(item.createdAt) < Date.parse(first.createdAt)
    )
      continue;
    saved.set(item.id, item);
    changed = true;
  }
  if (!changed) return list;
  return [
    ...[...saved.values()].sort(
      (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
    ),
    ...list.filter((item) => item.sending),
  ];
}

function lastChange(list: Shown[]) {
  let last: string | null = null;
  for (const item of list)
    if (
      !item.sending &&
      (!last || Date.parse(item.changedAt) > Date.parse(last))
    )
      last = item.changedAt;
  return last;
}

const warn = (text: string) => toast.error(text, { position: "top-center" });

const hasFiles = (event: React.DragEvent) =>
  event.dataTransfer.types.includes("Files");

// load, markRead and loadEarlier must keep the same identity between renders.
function typingText(people: ChatPerson[]) {
  const [first, second] = people.map((person) => person.name);
  if (people.length === 1) return `${first} is typing...`;
  if (people.length === 2) return `${first} and ${second} are typing...`;
  return `${people.length} people are typing...`;
}

export function ChatRoom({
  title,
  heading: Heading = "h2",
  before,
  people: renderPeople,
  crowd: firstCrowd = NOBODY,
  memberIds,
  room,
  me,
  owner = false,
  open = true,
  locked,
  initial,
  hasEarlier = false,
  load,
  loadEarlier,
  sendMessage,
  markRead,
  scope,
  below,
  className,
}: {
  title: string;
  heading?: "h1" | "h2";
  // Shown in front of the title.
  before?: React.ReactNode;
  people: (crowd: ChatPerson[]) => React.ReactNode;
  crowd?: ChatPerson[];
  memberIds?: string[];
  room: ChatRoomId;
  me: string;
  owner?: boolean;
  open?: boolean;
  locked?: React.ReactNode;
  initial: ChatMessage[];
  hasEarlier?: boolean;
  load: (since: string | null) => Promise<ChatMessage[]>;
  loadEarlier?: (
    before: string,
  ) => Promise<{ messages: ChatMessage[]; hasEarlier: boolean }>;
  sendMessage: (draft: ChatDraft) => Promise<SendResult>;
  markRead: () => Promise<number>;
  // Set while the top bar searches this chat.
  scope?: SearchScope;
  // Shown under the header.
  below?: React.ReactNode;
  className?: string;
}) {
  const router = useRouter();
  const canChange = useCanChange();
  const { people: crowd, typing } = useChatPeople(room, open, firstCrowd);
  const others = crowd.filter(
    (person) =>
      person.id !== me && (!memberIds || memberIds.includes(person.id)),
  );
  const nameList = crowd.map((person) => person.name).join("\n");
  const names = useMemo(() => mentionPattern(nameList.split("\n")), [nameList]);
  const photos = new Map(crowd.map((person) => [person.id, person]));
  const writing = others.filter((person) => person.typing);
  const online = others.filter((person) => person.online).length;
  const [messages, setMessages] = useState<Shown[]>(initial);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<PickedFile[]>([]);
  const [reading, setReading] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [images, setImages] = useState<OpenImages | null>(null);
  const [emojiFor, setEmojiFor] = useState<string | null>(null);
  const [reactionsOf, setReactionsOf] = useState<string | null>(null);
  const [infoOf, setInfoOf] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [away, setAway] = useState(false);
  const [missed, setMissed] = useState(0);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [more, setMore] = useState(hasEarlier);
  const [loadingEarlier, startEarlier] = useTransition();
  const keepFrom = useRef<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const knownRef = useRef(new Set<string>());
  const sinceRef = useRef<string | null>(lastChange(initial));

  const [lastInitial, setLastInitial] = useState(initial);
  if (lastInitial !== initial) {
    setLastInitial(initial);
    setMessages((list) => merge(list, initial));
  }

  const words = open ? (scope?.value.trim() ?? "") : "";
  const searching = Boolean(words);
  // Older messages, loaded for the search but not on screen.
  const [older, setOlder] = useState<{ items: Shown[]; done: boolean }>({
    items: [],
    done: false,
  });
  const [chosen, setChosen] = useState({ words: "", id: "" });
  const digFrom = useRef<string | null>(null);

  const hits = useMemo(() => {
    if (!words) return undefined;
    const shown = new Set(messages.map((item) => item.id));
    return [...older.items.filter((item) => !shown.has(item.id)), ...messages]
      .flatMap((item) => {
        const text = item.sending ? null : matchedText(item, words);
        if (!text) return [];
        const when = new Date(item.createdAt);
        return {
          id: item.id,
          title: item.authorId === me ? "You" : item.authorName,
          text,
          note: `${dayFormat.format(when)}, ${timeFormat.format(when)}`,
        };
      })
      .reverse();
  }, [words, older.items, messages, me]);
  const at = hits?.findIndex((hit) => hit.id === chosen.id) ?? -1;
  const current = searching && at >= 0 ? chosen.id : null;
  const digging = searching && more && !older.done;

  // Start at the newest match, and again when the words change.
  if (hits?.length && (chosen.words !== words || at < 0))
    setChosen({ words, id: hits[0].id });
  // A match that is not on screen brings its part of the chat in.
  if (current && !messages.some((item) => item.id === current)) {
    const from = Math.max(
      0,
      older.items.findIndex((item) => item.id === current) - BEFORE_MATCH,
    );
    setMessages((list) => merge(list, older.items.slice(from), true));
    setMore(from > 0 || !older.done);
  }

  useEffect(() => {
    if (!searching || !loadEarlier || !digFrom.current) return;
    let live = true;
    const dig = async (start: string) => {
      let items: Shown[] = [];
      let before: string | null = start;
      try {
        while (before) {
          const page = await loadEarlier(before);
          if (!live) return;
          items = [...page.messages, ...items];
          before = page.hasEarlier
            ? (page.messages[0]?.createdAt ?? null)
            : null;
          setOlder({ items, done: !before });
        }
      } catch {
        if (!live) return;
        warn("Older messages could not be searched.");
        setOlder({ items, done: true });
      }
    };
    void dig(digFrom.current);
    return () => {
      live = false;
    };
  }, [searching, loadEarlier]);

  useLayoutEffect(() => {
    digFrom.current = more
      ? (messages.find((item) => !item.sending)?.createdAt ?? null)
      : null;
    sinceRef.current = lastChange(messages);
    knownRef.current = new Set(messages.map((item) => item.id));
    const list = listRef.current;
    if (list && keepFrom.current !== null) {
      list.scrollTop = list.scrollHeight - keepFrom.current;
      keepFrom.current = null;
    } else if (list && atBottom.current) list.scrollTop = list.scrollHeight;
  }, [messages, more]);

  useLayoutEffect(() => {
    const list = listRef.current;
    const target = current && document.getElementById(`message-${current}`);
    if (!list || !target) return;
    atBottom.current = false;
    const box = target.getBoundingClientRect();
    list.scrollTop +=
      box.top -
      list.getBoundingClientRect().top -
      Math.max(0, (list.clientHeight - box.height) / 2);
  }, [current, words]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    let busy = false;

    const check = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const fresh = await load(sinceRef.current);
        if (!live || !fresh.length) return;
        if (!atBottom.current) {
          const since = sinceRef.current ? Date.parse(sinceRef.current) : 0;
          const added = fresh.filter(
            (item) =>
              item.authorId !== me &&
              !knownRef.current.has(item.id) &&
              Date.parse(item.createdAt) > since - 5000,
          );
          setMissed((count) => count + added.length);
        }
        setMessages((list) => merge(list, fresh));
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
  }, [open, load, me]);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const watcher = new ResizeObserver(() => {
      if (atBottom.current) list.scrollTop = list.scrollHeight;
    });
    watcher.observe(list);
    return () => watcher.disconnect();
  }, [open]);

  useEffect(() => {
    const screen = window.visualViewport;
    if (!screen) return;
    const root = document.documentElement;
    const fit = () => {
      const covered = Math.round(window.innerHeight - screen.height);
      const typing = covered > 120 && screen.scale === 1;
      root.style.setProperty("--chat-keyboard", `${typing ? covered : 0}px`);
      if (typing) window.scrollTo(0, 0);
    };
    fit();
    screen.addEventListener("resize", fit);
    return () => {
      screen.removeEventListener("resize", fit);
      root.style.removeProperty("--chat-keyboard");
    };
  }, []);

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

  function goTo(index: number) {
    const hit = hits?.[index];
    if (hit) setChosen({ words, id: hit.id });
  }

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
        setMessages((now) => merge(now, older.messages, true));
      } catch {
        warn("Older messages did not load. Try again.");
      }
    });
  }

  const actions = useMemo<MessageActions>(
    () => ({
      reply: (message) => {
        setEditing((now) => {
          if (now) setText("");
          return null;
        });
        setReplyTo(message);
        window.setTimeout(() => inputRef.current?.focus(), 50);
      },
      edit: (message) => {
        setReplyTo(null);
        setEditing(message);
        setText(message.body);
        window.setTimeout(() => inputRef.current?.focus(), 50);
      },
      react: (id, emoji) => {
        const put = (change: (item: Shown) => ChatMessage["reactions"]) =>
          setMessages((list) =>
            list.map((item) =>
              item.id === id ? { ...item, reactions: change(item) } : item,
            ),
          );
        let before: ChatMessage["reactions"] = [];
        put((item) => {
          before = item.reactions;
          const mine = before.find((reaction) => reaction.id === me);
          const rest = before.filter((reaction) => reaction.id !== me);
          return mine?.emoji === emoji
            ? rest
            : [...rest, { id: me, name: "You", emoji }];
        });
        reactToMessage(room, id, emoji)
          .then((result) => {
            if (result.ok) return put(() => result.data);
            put(() => before);
            warn(result.error);
          })
          .catch(() => {
            put(() => before);
            warn("The reaction was not saved. Try again.");
          });
      },
      moreEmojis: setEmojiFor,
      showReactions: setReactionsOf,
      info: setInfoOf,
      remove: setDeleting,
      openImages: setImages,
      jumpTo: (id) => {
        const target = document.getElementById(`message-${id}`);
        if (!target) return;
        target.scrollIntoView({ block: "center", behavior: "smooth" });
        setFlash(id);
        window.setTimeout(() => setFlash(null), 1500);
      },
    }),
    [me, room],
  );

  async function removeMessage(id: string) {
    const result = await deleteChatMessage(room, id).catch(() => null);
    if (!result?.ok) {
      warn(result?.error ?? "The message was not deleted. Try again.");
      return;
    }
    setMessages((list) =>
      list.map((item) =>
        item.id === id
          ? {
              ...item,
              body: "",
              files: [],
              reactions: [],
              deleted: true,
              deletedBy: { id: me, name: "You" },
            }
          : item,
      ),
    );
    setReplyTo((now) => (now?.id === id ? null : now));
    if (editing?.id === id) stopEditing();
  }

  const addFiles = useCallback(
    async (files: File[]) => {
      const right = files.filter((file) => {
        if (!file.size) warn(`${file.name} is empty.`);
        else if (file.size > UPLOAD_MAX) warn(tooBigText([file.name]));
        else return true;
        return false;
      });
      if (!right.length) return;
      const space = Math.max(0, CHAT_FILES_MAX - picked.length);
      if (right.length > space)
        warn(`Send up to ${CHAT_FILES_MAX} files at a time.`);
      setReading(true);
      try {
        for (const file of right.slice(0, space)) {
          const ready = await pickFile(file);
          setPicked((list) => [...list, ready]);
        }
      } finally {
        setReading(false);
      }
      inputRef.current?.focus();
    },
    [picked.length],
  );

  function removeFile(key: string) {
    const item = picked.find((file) => file.key === key);
    if (item) URL.revokeObjectURL(item.url);
    setPicked((list) => list.filter((file) => file.key !== key));
  }

  const asFile = (item: PickedFile): ChatFile => ({
    path: item.url,
    name: item.file.name,
    type: item.file.type,
    size: item.file.size,
    width: item.width,
    height: item.height,
    duration: item.duration,
    wave: item.wave,
  });

  // A photo or video can be looked at large before it is sent.
  function openPicked(key: string) {
    const large = picked.filter((item) => opensLarge(item.file));
    setImages({
      files: large.map(asFile),
      index: large.findIndex((item) => item.key === key),
    });
  }

  async function uploadAll(files: PickedFile[], tempId: string) {
    const total = files.reduce((sum, item) => sum + item.file.size, 0);
    const sent = files.map(() => 0);
    return Promise.all(
      files.map(async (item, index): Promise<ChatFile> => {
        const { file, width, height } = item;
        const begun = await startChatUpload(room, {
          name: file.name,
          size: file.size,
        });
        if (!begun.ok) throw new Error(begun.error);
        await putFile(begun.data.url, file, (loaded) => {
          sent[index] = loaded;
          const done = sent.reduce((sum, value) => sum + value, 0);
          const progress = Math.min(100, Math.round((done / total) * 100));
          setMessages((list) =>
            list.map((entry) =>
              entry.id === tempId ? { ...entry, progress } : entry,
            ),
          );
        });
        return {
          path: begun.data.path,
          name: file.name,
          type: file.type,
          size: file.size,
          width,
          height,
          duration: item.duration ?? null,
          wave: item.wave ?? null,
        };
      }),
    );
  }

  function stopEditing() {
    setEditing(null);
    setText("");
  }

  async function saveEdit(message: ChatMessage) {
    const body = text.trim();
    if (body === message.body) return stopEditing();
    if (!body && !message.files.length) {
      warn("Write a message first.");
      return;
    }
    const put = (change: Partial<Shown>) =>
      setMessages((list) =>
        list.map((item) =>
          item.id === message.id ? { ...item, ...change } : item,
        ),
      );
    stopEditing();
    put({ body, edited: true });
    const result = await editChatMessage(room, message.id, body).catch(
      () => null,
    );
    if (result?.ok) return;
    put({ body: message.body, edited: message.edited });
    warn(result?.error ?? "The change was not saved. Try again.");
  }

  async function send(voice?: PickedFile) {
    if (editing && !voice) return saveEdit(editing);
    const body = text.trim();
    const files = voice ? [...picked, voice] : picked;
    const reply = replyTo;
    if ((reading && !voice) || (!body && !files.length)) return;
    if (body.length > 4000) {
      warn("That message is too long.");
      return;
    }
    const now = new Date().toISOString();
    const temp: Shown = {
      id: `sending-${crypto.randomUUID()}`,
      authorId: me,
      authorName: "You",
      body,
      files: files.map(asFile),
      reactions: [],
      reply,
      deleted: false,
      edited: false,
      deletedBy: null,
      createdAt: now,
      changedAt: now,
      sending: true,
    };
    atBottom.current = true;
    setMessages((list) => [...list, temp]);
    setText("");
    setPicked([]);
    setReplyTo(null);
    typing(false);

    try {
      const uploaded = await uploadAll(files, temp.id);
      const result = await sendMessage({
        body,
        files: uploaded,
        replyTo: reply?.id ?? null,
      });
      if (!result.ok) throw new Error(result.error);
      setMessages((list) =>
        merge(
          list.filter((item) => item.id !== temp.id),
          [result.data.message],
        ),
      );
      for (const item of files) URL.revokeObjectURL(item.url);
    } catch (error) {
      setMessages((list) => list.filter((item) => item.id !== temp.id));
      setText((current) => current || body);
      setPicked((current) => [...files, ...current]);
      setReplyTo((current) => current ?? reply);
      warn(
        error instanceof Error && error.message !== "Failed to fetch"
          ? error.message
          : "The message was not sent. Try again.",
      );
    }
  }

  function toBottom() {
    const list = listRef.current;
    list?.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
  }

  const reactions =
    messages.find((item) => item.id === reactionsOf)?.reactions ?? [];
  const upTo = readUpTo(messages, crowd);
  const byId = new Map(messages.map((item) => [item.id, item]));

  return (
    <section
      data-chat-room
      className={cn(
        "relative flex min-h-0 flex-col overflow-hidden",
        className,
      )}
      onDragOver={(event) => {
        if (!open || !canChange || !hasFiles(event)) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setDragging(false);
      }}
      onDrop={(event) => {
        if (!open || !canChange || !hasFiles(event)) return;
        event.preventDefault();
        setDragging(false);
        void addFiles([...event.dataTransfer.files]);
      }}
    >
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-black/[0.07] bg-white/70 px-4">
        {before}
        <div className="min-w-0 flex-1">
          <Heading className="truncate text-[15px] leading-5 font-semibold">
            {title}
          </Heading>
          {open && (writing.length || online) ? (
            <p
              aria-live="polite"
              className={cn(
                "h-4 truncate text-xs leading-4 tabular-nums",
                writing.length ? "text-gd-green-ink" : "text-black/55",
              )}
            >
              {writing.length
                ? typingText(writing)
                : online
                  ? `${online} online`
                  : null}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {renderPeople(crowd)}
        </div>
      </header>

      {open ? below : null}
      {scope && open ? (
        <PageScope {...scope} busy={digging} hits={hits} at={at} goTo={goTo} />
      ) : null}
      {scope && hits ? (
        <div className="flex shrink-0 items-center gap-1 border-b border-black/[0.07] py-1 pr-2 pl-4">
          <p
            aria-live="polite"
            className="text-muted-foreground min-w-0 flex-1 truncate text-xs tabular-nums"
          >
            {hits.length
              ? `${at + 1} of ${hits.length}`
              : digging
                ? "Searching older messages"
                : "No messages found"}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Older match"
            disabled={at >= hits.length - 1}
            onClick={() => goTo(at + 1)}
          >
            <ChevronUp />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Newer match"
            disabled={at <= 0}
            onClick={() => goTo(at - 1)}
          >
            <ChevronDown />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Close search"
            onClick={() => scope.search("")}
          >
            <X />
          </Button>
        </div>
      ) : null}

      {open ? (
        <>
          <div className="relative flex min-h-0 flex-1 flex-col">
            <div
              ref={listRef}
              onScroll={(event) => {
                const list = event.currentTarget;
                atBottom.current =
                  list.scrollHeight - list.scrollTop - list.clientHeight < 80;
                setAway(!atBottom.current);
                if (atBottom.current) setMissed(0);
              }}
              className="min-h-0 flex-1 space-y-1 overflow-x-hidden overflow-y-auto overscroll-contain px-3 py-3 sm:px-4 sm:py-4"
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
                    Boolean(before.activity) ||
                    before.authorId !== message.authorId ||
                    Date.parse(message.createdAt) -
                      Date.parse(before.createdAt) >
                      5 * 60_000;
                  const dayLine = newDay ? (
                    <p className="py-3 text-center">
                      <span className="text-muted-foreground inline-block rounded-full border border-black/[0.07] bg-white px-2.5 py-0.5 text-[11px] font-medium shadow-xs">
                        {dayFormat.format(new Date(message.createdAt))}
                      </span>
                    </p>
                  ) : null;
                  if (message.activity)
                    return (
                      <div key={message.id} id={`message-${message.id}`}>
                        {dayLine}
                        <UpdateLine
                          message={message}
                          me={me}
                          photo={photos.get(message.authorId ?? "")?.photo}
                          time={timeFormat.format(new Date(message.createdAt))}
                        />
                      </div>
                    );
                  return (
                    <div key={message.id} id={`message-${message.id}`}>
                      {dayLine}
                      <div
                        className={cn(
                          "relative flex flex-col",
                          mine ? "items-end pr-9" : "items-start pl-9",
                          newAuthor && !newDay && "pt-2",
                        )}
                      >
                        {newAuthor ? (
                          <Face
                            big
                            name={
                              photos.get(message.authorId ?? "")?.name ??
                              message.authorName
                            }
                            photo={photos.get(message.authorId ?? "")?.photo}
                            online={
                              !mine &&
                              photos.get(message.authorId ?? "")?.online
                            }
                            className={cn(
                              "absolute",
                              mine ? "right-0" : "left-0",
                              newDay ? "top-0" : "top-2",
                            )}
                          />
                        ) : null}
                        {newAuthor ? (
                          <span className="mb-1 px-1 text-[11px] text-black/55">
                            {mine ? "You" : message.authorName}
                            <span className="ml-1.5 tabular-nums">
                              {timeFormat.format(new Date(message.createdAt))}
                            </span>
                          </span>
                        ) : null}
                        <MessageBubble
                          message={message}
                          quote={
                            message.reply
                              ? (byId.get(message.reply.id) ?? message.reply)
                              : null
                          }
                          names={names}
                          me={me}
                          canDelete={mine || owner}
                          canWrite={canChange}
                          flash={flash === message.id || current === message.id}
                          find={words}
                          seen={mine ? seenState(message, upTo, others) : null}
                          actions={actions}
                        />
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="grid h-full place-items-center text-xs text-black/55">
                  No messages yet
                </p>
              )}
            </div>
            {away ? (
              <Button
                type="button"
                variant="outline"
                aria-label="Go to the newest message"
                onClick={toBottom}
                className="absolute right-4 bottom-3 rounded-full shadow-md"
              >
                {missed ? (
                  <span className="tabular-nums">{missed} new</span>
                ) : null}
                <ArrowDown />
              </Button>
            ) : null}
          </div>

          {canChange ? (
            <ChatComposer
              inputRef={inputRef}
              me={me}
              crowd={others}
              text={text}
              picked={picked}
              reading={reading}
              replyTo={replyTo}
              editing={editing}
              onText={(value) => {
                setText(value);
                typing(Boolean(value.trim()));
              }}
              onFiles={(files) => void addFiles(files)}
              onOpen={openPicked}
              onRemove={removeFile}
              onCancelReply={() => setReplyTo(null)}
              onCancelEdit={stopEditing}
              onEditLast={() => {
                const last = messages.findLast(
                  (item) =>
                    item.authorId === me &&
                    !item.sending &&
                    !item.deleted &&
                    item.body,
                );
                if (last) actions.edit(last);
              }}
              onSend={() => void send()}
              onVoice={(voice) => void send(voice)}
            />
          ) : null}
          {dragging ? (
            <div className="border-gd-green-edge pointer-events-none absolute inset-2 z-10 grid place-items-center rounded-xl border-2 border-dashed bg-white/90 text-sm font-medium">
              <span className="flex items-center gap-2">
                <Paperclip className="size-4" />
                Drop to attach
              </span>
            </div>
          ) : null}
          <ImageViewer open={images} onChange={setImages} />
          <Dialog
            open={emojiFor !== null}
            onOpenChange={() => setEmojiFor(null)}
          >
            <DialogContent
              showCloseButton={false}
              aria-describedby={undefined}
              className="w-76 overflow-hidden p-0"
            >
              <DialogTitle className="sr-only">Pick a reaction</DialogTitle>
              <EmojiPanel
                onPick={(emoji) => {
                  if (emojiFor) actions.react(emojiFor, emoji);
                  setEmojiFor(null);
                }}
              />
            </DialogContent>
          </Dialog>
          <Dialog
            open={reactions.length > 0}
            onOpenChange={() => setReactionsOf(null)}
          >
            <DialogContent
              aria-describedby={undefined}
              className="max-h-[70dvh] gap-3 overflow-y-auto"
            >
              <DialogTitle>Reactions</DialogTitle>
              <ul className="space-y-1">
                {reactions.map((item) => (
                  <li
                    key={item.id}
                    className="flex min-h-10 items-center gap-2.5"
                  >
                    <Face
                      big
                      name={item.name}
                      photo={photos.get(item.id)?.photo}
                    />
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {item.id === me ? "You" : item.name}
                    </span>
                    {item.id === me && reactionsOf && canChange ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => actions.react(reactionsOf, item.emoji)}
                      >
                        Remove
                      </Button>
                    ) : null}
                    <span className="text-xl leading-none">{item.emoji}</span>
                  </li>
                ))}
              </ul>
            </DialogContent>
          </Dialog>
          <MessageInfo
            message={(infoOf && byId.get(infoOf)) || null}
            upTo={upTo}
            crowd={crowd}
            members={
              memberIds
                ? crowd.filter((person) => memberIds.includes(person.id))
                : crowd
            }
            me={me}
            sent={whenSent(infoOf ? byId.get(infoOf)?.createdAt : undefined)}
            onClose={() => setInfoOf(null)}
          />
          <AlertDialog
            open={deleting !== null}
            onOpenChange={() => setDeleting(null)}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this for everyone?</AlertDialogTitle>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={() => deleting && void removeMessage(deleting)}
                >
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      ) : (
        locked
      )}
    </section>
  );
}
