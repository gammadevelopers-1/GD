export type ChatFile = {
  path: string;
  name: string;
  type: string;
  size: number;
  width: number | null;
  height: number | null;
  duration?: number | null;
  wave?: number[] | null;
};

export type ChatReaction = { id: string; name: string; emoji: string };

export type ChatQuote = {
  id: string;
  authorId: string | null;
  authorName: string;
  body: string;
  files: ChatFile[];
  deleted: boolean;
};

export type ChatMessage = ChatQuote & {
  createdAt: string;
  changedAt: string;
  edited: boolean;
  deletedBy: { id: string | null; name: string } | null;
  reactions: ChatReaction[];
  reply: ChatQuote | null;
  // Task chats only: set when the line says what someone changed on the task
  // ("status", "date", "links", ...), null for a message someone wrote.
  activity?: string | null;
};

export type ChatDraft = {
  body: string;
  files: ChatFile[];
  replyTo: string | null;
};

// "team", "channel/<id>", or the id of a task.
export type ChatRoomId = "team" | `channel/${string}` | (string & {});

export const CHAT_BUCKET = "app-chat-files";
export const CHAT_FILE_MAX = 50 * 1024 * 1024;
export const CHAT_FILES_MAX = 10;
export const QUICK_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

const UUID = /^[0-9a-f-]{36}$/i;

export const channelRoom = (id: string): ChatRoomId => `channel/${id}`;

export function roomKind(room: string) {
  if (room === "team") return "team" as const;
  const [first, id, ...rest] = room.split("/");
  if (first === "channel" && UUID.test(id ?? "") && !rest.length)
    return "channel" as const;
  return UUID.test(room) ? ("task" as const) : null;
}

export const roomHref = (channelId: string | null) =>
  channelId ? `/chat/${channelId}` : "/chat";

export function isChatPath(path: string) {
  const parts = path.split("/");
  const inRoom =
    (parts[0] === "team" && parts.length === 3) ||
    (["task", "channel"].includes(parts[0]) &&
      parts.length === 4 &&
      UUID.test(parts[1]));
  return (
    inRoom &&
    UUID.test(parts[parts.length - 2]) &&
    /^[\w.-]{1,140}$/.test(parts[parts.length - 1])
  );
}

export function cleanDraft(draft: ChatDraft) {
  const body = String(draft?.body ?? "").trim();
  const files = Array.isArray(draft?.files) ? draft.files : [];
  const wrong = (error: string) => ({ ok: false as const, error });
  if (!body && !files.length) return wrong("Write a message first.");
  if (body.length > 4000) return wrong("That message is too long.");
  if (files.length > CHAT_FILES_MAX)
    return wrong(`Send up to ${CHAT_FILES_MAX} files at a time.`);
  if (draft.replyTo && !UUID.test(draft.replyTo))
    return wrong("That message was not found.");
  return {
    ok: true as const,
    row: { body, files, reply_to: draft.replyTo || null },
  };
}

// A few seconds of overlap, so a message saved late is not missed.
export function pollFrom(since: string | null) {
  const time = since ? Date.parse(since) : NaN;
  return Number.isNaN(time) ? null : new Date(time - 5000).toISOString();
}

export function isVoice(file: { wave?: number[] | null }) {
  return Boolean(file.wave?.length);
}

export function clock(seconds: number) {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

export function fileKind(file: { type: string }) {
  if (/^image\/(png|jpe?g|gif|webp|avif|bmp)$/.test(file.type)) return "image";
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/")) return "audio";
  return "document";
}

// Photos and videos open large.
export function opensLarge(file: { type: string }) {
  return ["image", "video"].includes(fileKind(file));
}

export function fileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function fileUrl(file: ChatFile, download = false) {
  if (file.path.startsWith("blob:")) return file.path;
  const query = new URLSearchParams({ path: file.path });
  if (download) query.set("name", file.name);
  return `/api/chat/file?${query}`;
}

export function previewText(message: { body: string; files: ChatFile[] }) {
  if (message.body) return message.body;
  if (message.files.length > 1) return `${message.files.length} files`;
  const [file] = message.files;
  if (!file) return "";
  if (isVoice(file)) return `Voice message (${clock(file.duration ?? 0)})`;
  const kind = fileKind(file);
  if (kind === "image") return "Photo";
  if (kind === "video") return "Video";
  return file.name;
}

let emojiOnly: RegExp | null = null;
try {
  emojiOnly = new RegExp("^\\p{RGI_Emoji}{1,3}$", "v");
} catch {
  emojiOnly = null;
}

export function isBigEmoji(text: string) {
  return emojiOnly?.test(text.replace(/\s/g, "")) ?? false;
}
