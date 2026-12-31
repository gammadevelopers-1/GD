import "server-only";

import { cache } from "react";
import {
  BELL_KINDS,
  NEEDED_KINDS,
  OPEN_KINDS,
  type NotificationKind,
} from "@/lib/notifications/kinds";
import type { ChatFile } from "@/lib/chat/messages";
import { chatPhotoUrl } from "@/lib/chat/people";
import { createClient } from "@/lib/supabase/server";
import { canSee, canSeeSales } from "@/lib/team/tabs";
import { projectLogoUrl } from "@/lib/work/resources";
import type { Viewer } from "@/data/auth";
import type { ClientViewer } from "@/data/portal";

export type Notification = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string | null;
  href: string | null;
  actorName: string | null;
  createdAt: string;
  read: boolean;
};

export type Inbox = {
  items: Notification[];
  unread: number;
  // Changes when something new comes in or something is read anywhere.
  stamp: string | null;
  // What the phone and computer may still show, as of that time.
  tags: string[];
  at: string | null;
};

export type InboxMessage = {
  id: string;
  authorName: string;
  photo: string | null;
  body: string;
  files: ChatFile[];
  createdAt: string;
};

export type InboxChat = {
  taskId: string | null;
  channelId: string | null;
  number: number | null;
  title: string;
  project: string | null;
  logo: string | null;
  logoDark: string | null;
  unread: number;
  messages: InboxMessage[];
};

const INBOX_LIMIT = 30;

// Someone on the team, or a client.
export type Reader = Viewer | ClientViewer;

const kindsFor = (viewer: Reader) => (kind: NotificationKind) => {
  if (OPEN_KINDS.includes(kind)) return true;
  if (!("role" in viewer)) return false;
  if (kind === "team_chat") return canSee(viewer, "chat");
  if (kind.startsWith("task_")) return canSee(viewer, "projects");
  if (kind === "hiring_application") return canSee(viewer, "hiring");
  return canSeeSales(viewer);
};

export async function getNewsStamp(viewer: Reader): Promise<string | null> {
  const supabase = await createClient();
  const kinds = NEEDED_KINDS.filter(kindsFor(viewer));
  const mine = (options?: { count: "exact"; head: true }) =>
    supabase
      .from("app_notifications")
      .select("created_at", options)
      .eq("profile_id", viewer.id)
      .in("kind", kinds);
  const [{ data, error }, { count }] = await Promise.all([
    mine().order("created_at", { ascending: false }).limit(1).maybeSingle(),
    mine({ count: "exact", head: true }).is("read_at", null),
  ]);
  return error ? null : `${data?.created_at ?? ""}/${count ?? 0}`;
}

type Row = Record<string, unknown>;

// Every message not read yet, by chat, newest chat first.
export const getMessageInbox = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.rpc("app_message_inbox");
  const inbox = (data ?? {}) as { at?: string; tags?: string[]; chats?: Row[] };
  const chats = (inbox.chats ?? []).map((row): InboxChat => ({
    taskId: row.task_id ? String(row.task_id) : null,
    channelId: row.channel_id ? String(row.channel_id) : null,
    number: row.number ? Number(row.number) : null,
    title: row.title ? String(row.title) : "Team chat",
    project: row.project ? String(row.project) : null,
    logo: projectLogoUrl(row.logo_path),
    logoDark: projectLogoUrl(row.logo_dark_path),
    unread: Number(row.unread),
    messages: (row.messages as Row[]).map((message) => ({
      id: String(message.id),
      authorName: String(message.author_name || "Someone"),
      photo: chatPhotoUrl(message.avatar_path),
      body: String(message.body ?? ""),
      files: (message.files as ChatFile[] | null) ?? [],
      createdAt: String(message.created_at),
    })),
  }));
  const sum = (list: InboxChat[]) =>
    list.reduce((total, chat) => total + chat.unread, 0);
  return {
    at: inbox.at ?? null,
    tags: inbox.tags ?? [],
    chats,
    // Team chat and every channel.
    chatUnread: sum(chats.filter((chat) => !chat.taskId)),
    tasksUnread: sum(chats.filter((chat) => chat.taskId)),
  };
});

// Unread messages by task id.
export async function getTaskUnread() {
  const { chats } = await getMessageInbox();
  return Object.fromEntries(
    chats.flatMap((chat) => (chat.taskId ? [[chat.taskId, chat.unread]] : [])),
  ) as Record<string, number>;
}

// Unread messages by channel id, and under "team" for Team chat.
export async function getChannelUnread() {
  const { chats } = await getMessageInbox();
  return Object.fromEntries(
    chats.flatMap((chat) =>
      chat.taskId ? [] : [[chat.channelId ?? "team", chat.unread]],
    ),
  ) as Record<string, number>;
}

export const getMyNotifications = cache(
  async (viewer: Reader): Promise<Inbox> => {
    const supabase = await createClient();
    const bellKinds = BELL_KINDS.filter(kindsFor(viewer));

    const [{ data, error }, { count }, stamp, { tags, at }] = await Promise.all(
      [
        supabase
          .from("app_notifications")
          .select(
            "id, kind, title, body, href, created_at, read_at, actor:actor_id(full_name, display_name)",
          )
          .eq("profile_id", viewer.id)
          .in("kind", bellKinds)
          .order("created_at", { ascending: false })
          .limit(INBOX_LIMIT),
        supabase
          .from("app_notifications")
          .select("id", { count: "exact", head: true })
          .eq("profile_id", viewer.id)
          .in("kind", bellKinds)
          .is("read_at", null),
        getNewsStamp(viewer),
        getMessageInbox(),
      ],
    );
    const extra = { stamp, tags, at };

    if (error || !data) return { items: [], unread: 0, ...extra };

    const items = data.map((row) => {
      const actor = row.actor as unknown as {
        full_name: string | null;
        display_name: string | null;
      } | null;

      return {
        id: String(row.id),
        kind: String(row.kind) as NotificationKind,
        title: String(row.title),
        body: row.body ? String(row.body) : null,
        href: row.href ? String(row.href) : null,
        actorName: actor
          ? (actor.display_name ?? actor.full_name ?? null)
          : null,
        createdAt: String(row.created_at),
        read: row.read_at !== null,
      };
    });

    return {
      ...extra,
      items,
      unread: count ?? items.filter((item) => !item.read).length,
    };
  },
);
