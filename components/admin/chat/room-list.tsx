"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronsUpDown, Hash, MessagesSquare, Plus } from "lucide-react";

import { AheadLink } from "@/components/admin/ahead";
import { ChannelDialog } from "@/components/admin/chat/channel-dialog";
import { UnreadCount } from "@/components/admin/nav-count";
import { ProjectLogo } from "@/components/admin/work/project-logo";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { FOCUS_RING } from "@/lib/admin-ui";
import type { ChannelPerson, ChatChannel } from "@/lib/chat/channels";
import { roomHref } from "@/lib/chat/messages";
import { cn } from "@/lib/utils";

export type Rooms = {
  team: boolean;
  channels: ChatChannel[];
  unread: Record<string, number>;
  // Only for the Super Admin, who makes the channels.
  accounts: ChannelPerson[] | null;
  me: string;
};

export function RoomList({ rooms }: { rooms: Rooms }) {
  return (
    <nav
      aria-label="Chats"
      className="hidden w-60 shrink-0 overflow-y-auto overscroll-contain border-r border-black/[0.07] p-3 lg:block"
    >
      <RoomLinks rooms={rooms} />
    </nav>
  );
}

// On a phone the same list opens from the top of the chat.
export function RoomPicker({ rooms }: { rooms: Rooms }) {
  const [open, setOpen] = useState(false);
  const here = usePathname();
  const waiting = Object.entries(rooms.unread).reduce(
    (total, [id, count]) =>
      roomHref(id === "team" ? null : id) === here ? total : total + count,
    0,
  );
  if (!rooms.accounts && rooms.channels.length + Number(rooms.team) < 2)
    return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label={
            waiting ? `Other chats, ${waiting} unread` : "Other chats"
          }
          className="h-10 shrink-0 px-2.5 md:h-8 lg:hidden"
        >
          <MessagesSquare />
          {waiting ? <UnreadCount count={waiting} /> : <ChevronsUpDown />}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={12}
        className="max-h-[70dvh] w-72 overflow-y-auto p-2"
      >
        <RoomLinks rooms={rooms} onPick={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

function RoomLinks({ rooms, onPick }: { rooms: Rooms; onPick?: () => void }) {
  const [adding, setAdding] = useState(false);
  const channels = rooms.channels.filter((channel) => !channel.project);
  const clients = rooms.channels.filter((channel) => channel.project);
  const { accounts } = rooms;

  return (
    <>
      {rooms.team ? (
        <RoomLink
          href="/chat"
          label="Team chat"
          unread={rooms.unread.team}
          onPick={onPick}
        >
          <MessagesSquare className="size-4 shrink-0" />
        </RoomLink>
      ) : null}

      {channels.length || accounts ? (
        <Group
          label="Channels"
          action={
            accounts ? (
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="New channel"
                title="New channel"
                className="size-10 md:size-7"
                onClick={() => setAdding(true)}
              >
                <Plus />
              </Button>
            ) : null
          }
        >
          {channels.length ? (
            channels.map((channel) => (
              <RoomLink
                key={channel.id}
                href={roomHref(channel.id)}
                label={channel.name}
                unread={rooms.unread[channel.id]}
                onPick={onPick}
              >
                <Hash className="size-4 shrink-0" />
              </RoomLink>
            ))
          ) : (
            <p className="text-muted-foreground px-2.5 py-1.5 text-[13px]">
              No channels yet
            </p>
          )}
        </Group>
      ) : null}

      {clients.length ? (
        <Group label="Clients">
          {clients.map((channel) => (
            <RoomLink
              key={channel.id}
              href={roomHref(channel.id)}
              label={
                channel.ownList
                  ? `${channel.project?.name} / ${channel.name}`
                  : channel.name
              }
              unread={rooms.unread[channel.id]}
              onPick={onPick}
            >
              <ProjectLogo
                name={channel.project?.name ?? channel.name}
                logo={channel.project?.logo}
                logoDark={channel.project?.logoDark}
                size="xs"
              />
            </RoomLink>
          ))}
        </Group>
      ) : null}

      {accounts ? (
        <ChannelDialog
          open={adding}
          onClose={() => setAdding(false)}
          accounts={accounts}
          me={rooms.me}
          clients={clients.flatMap((channel) =>
            channel.project && !channel.ownList ? [channel.project] : [],
          )}
        />
      ) : null}
    </>
  );
}

export function Group({
  label,
  action,
  children,
}: {
  label: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-4">
      <div className="mb-0.5 flex h-8 items-center justify-between pl-2.5">
        <h2 className="text-muted-foreground text-xs">{label}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function RoomLink({
  href,
  label,
  unread = 0,
  onPick,
  children,
}: {
  href: string;
  label: string;
  unread?: number;
  onPick?: () => void;
  children: React.ReactNode;
}) {
  const active = usePathname() === href;
  return (
    <AheadLink
      href={href}
      aria-current={active ? "page" : undefined}
      onClick={onPick}
      className={cn(
        "flex h-10 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors duration-150 md:h-8",
        active
          ? "bg-gd-green/14 text-gd-green-ink"
          : "text-foreground hover:bg-black/[0.05]",
        FOCUS_RING,
      )}
    >
      {children}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {active ? null : <UnreadCount count={unread} />}
    </AheadLink>
  );
}
