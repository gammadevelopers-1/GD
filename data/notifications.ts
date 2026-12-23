import "server-only";

import { cache } from "react";
import {
  BELL_KINDS,
  NEEDED_KINDS,
  type NotificationKind,
} from "@/lib/notifications/kinds";
import { createClient } from "@/lib/supabase/server";
import { canSee, canSeeSales } from "@/lib/team/tabs";
import type { Viewer } from "@/data/auth";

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
  latestAt: string | null;
  chatUnread: number;
};

const INBOX_LIMIT = 30;

export const getMyNotifications = cache(
  async (viewer: Viewer): Promise<Inbox> => {
    const supabase = await createClient();
    const allowed = (kind: NotificationKind) =>
      kind === "team_chat"
        ? canSee(viewer, "chat")
        : kind.startsWith("task_")
          ? canSee(viewer, "projects")
          : canSeeSales(viewer);
    const bellKinds = BELL_KINDS.filter(allowed);

    const [{ data, error }, { count }, { data: latest }, { count: chat }] =
      await Promise.all([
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
        supabase
          .from("app_notifications")
          .select("created_at")
          .eq("profile_id", viewer.id)
          .in("kind", NEEDED_KINDS.filter(allowed))
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("app_notifications")
          .select("id", { count: "exact", head: true })
          .eq("profile_id", viewer.id)
          .eq("kind", "team_chat")
          .is("read_at", null),
      ]);
    const extra = {
      latestAt: latest ? String(latest.created_at) : null,
      chatUnread: chat ?? 0,
    };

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
