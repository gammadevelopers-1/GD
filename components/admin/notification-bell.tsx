"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlarmClock,
  Banknote,
  Bell,
  CalendarCheck,
  ChartNoAxesColumn,
  CheckCheck,
  FileSignature,
  FolderDown,
  ListChecks,
  Megaphone,
  MessageCircle,
  NotebookPen,
  Repeat2,
  UserPlus,
  Mail,
  UsersRound,
} from "lucide-react";
import { markNotificationsRead } from "@/app/(admin)/notifications/actions";
import { TOP_ICON, TopBadge } from "@/components/admin/top-bar";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { PushPrompt } from "@/components/admin/push-prompt";
import type { Inbox } from "@/data/notifications";
import type { NotificationKind } from "@/lib/notifications/kinds";
import { timeAgo } from "@/lib/projects/format";
import { useBellNews } from "@/lib/hooks/use-bell-news";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const ICONS: Record<NotificationKind, typeof Bell> = {
  sales_meeting: CalendarCheck,
  sales_meeting_soon: AlarmClock,
  sales_notes_due: NotebookPen,
  sales_step: ListChecks,
  sales_follow_up: Repeat2,
  task_chat: MessageCircle,
  task_people: UserPlus,
  team_chat: MessageCircle,
  channel_chat: MessageCircle,
  channel_people: UsersRound,
  announcement: Megaphone,
  contract: FileSignature,
  client_meeting: CalendarCheck,
  client_file: FolderDown,
  client_payment: Banknote,
  performance: ChartNoAxesColumn,
  hiring_application: UserPlus,
  hiring_booking: CalendarCheck,
  hiring_mail: Mail,
};

export function NotificationBell({ inbox }: { inbox: Inbox }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [, startReading] = useTransition();
  const [readHere, setReadHere] = useState<string[]>([]);

  useBellNews(inbox);

  const shown = useMemo(() => {
    const marked = new Set(readHere);
    const items = inbox.items.map((item) =>
      item.read || marked.has(item.id) ? { ...item, read: true } : item,
    );
    return { items, unread: items.filter((item) => !item.read).length };
  }, [inbox, readHere]);

  function readAll() {
    const ids = inbox.items.map((item) => item.id);
    setReadHere((current) => [...new Set([...current, ...ids])]);
    startReading(async () => {
      await markNotificationsRead();
      router.refresh();
    });
  }

  function readOne(id: string) {
    setReadHere((current) => [...new Set([...current, id])]);
    startReading(async () => {
      await markNotificationsRead([id]);
      router.refresh();
    });
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          type="button"
          title="Notifications"
          aria-label={
            shown.unread
              ? `Notifications, ${shown.unread} unread`
              : "Notifications"
          }
          className={TOP_ICON}
        >
          <Bell />
          <TopBadge count={shown.unread} />
        </Button>
      </SheetTrigger>

      <SheetContent
        aria-describedby={undefined}
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
      >
        <SheetHeader className="flex-row items-center gap-3 border-b border-black/[0.07] py-3.5 pr-14 pl-5">
          <SheetTitle className="mr-auto text-lg font-semibold tracking-[-0.02em]">
            Notifications
          </SheetTitle>
          {shown.unread ? (
            <Button variant="ghost" size="sm" type="button" onClick={readAll}>
              <CheckCheck />
              Mark all read
            </Button>
          ) : null}
        </SheetHeader>

        <PushPrompt place="bell" />

        {shown.items.length ? (
          <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
            {shown.items.map((item) => {
              const Icon = ICONS[item.kind] ?? Bell;
              const row = (
                <>
                  <span
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-xl",
                      item.read
                        ? "bg-black/[0.05] text-black/55"
                        : "bg-brand/12 text-gd-green-deep",
                    )}
                  >
                    <Icon className="size-4" strokeWidth={1.7} />
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="flex items-start gap-2">
                      <span
                        className={cn(
                          "line-clamp-2 min-w-0 flex-1 text-sm leading-5",
                          item.read
                            ? "font-medium text-black/65"
                            : "font-semibold text-black/85",
                        )}
                      >
                        {item.title}
                      </span>
                      <span className="shrink-0 text-xs leading-5 text-black/55 tabular-nums">
                        {timeAgo(item.createdAt)}
                      </span>
                    </span>
                    {item.body ? (
                      <span className="mt-0.5 line-clamp-4 text-[13px] leading-5 whitespace-pre-line text-black/60">
                        {item.body}
                      </span>
                    ) : null}
                  </span>

                  {item.read ? null : (
                    <span className="bg-gd-green mt-2 size-1.5 shrink-0 rounded-full" />
                  )}
                </>
              );

              const shared =
                "flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left whitespace-normal transition-colors duration-150 hover:bg-black/[0.04]";

              return (
                <li key={item.id}>
                  {item.href ? (
                    <Link
                      href={item.href}
                      onClick={() => {
                        setOpen(false);
                        if (!item.read) readOne(item.id);
                      }}
                      className={shared}
                    >
                      {row}
                    </Link>
                  ) : (
                    <Button
                      variant="bare"
                      size="none"
                      type="button"
                      onClick={() => readOne(item.id)}
                      className={cn(shared, "cursor-pointer")}
                    >
                      {row}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="grid flex-1 place-content-center justify-items-center gap-2 p-8 text-sm text-black/55">
            <Bell className="size-5" />
            Nothing yet
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
