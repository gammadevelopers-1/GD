"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronsUpDown, Hash, MessagesSquare } from "lucide-react";

import { Group, RoomLink } from "@/components/admin/chat/room-list";
import { UnreadCount } from "@/components/admin/nav-count";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { clientPage } from "@/lib/clients/pages";
import { roomName, type ClientRoom } from "@/lib/clients/work";

type Props = { projectId: string; rooms: ClientRoom[] };

const hrefOf = (projectId: string, room: ClientRoom) =>
  clientPage(projectId, `/chat/${room.id}`);

// The rooms next to the chat, like the team has them.
export function ClientRoomList(props: Props) {
  return (
    <nav
      aria-label="Chats"
      className="hidden w-60 shrink-0 overflow-y-auto overscroll-contain border-r border-black/[0.07] p-3 lg:block"
    >
      <Rooms {...props} />
    </nav>
  );
}

export function ClientRoomPicker({ projectId, rooms }: Props) {
  const [open, setOpen] = useState(false);
  const here = usePathname();
  if (rooms.length < 2) return null;
  const waiting = rooms.reduce(
    (total, room) =>
      hrefOf(projectId, room) === here ? total : total + room.unread,
    0,
  );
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
        <Rooms
          projectId={projectId}
          rooms={rooms}
          onPick={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

function Rooms({ projectId, rooms, onPick }: Props & { onPick?: () => void }) {
  const channels = rooms.filter((room) => room.name);
  return (
    <>
      {rooms
        .filter((room) => !room.name)
        .map((room) => (
          <RoomLink
            key={room.id}
            href={hrefOf(projectId, room)}
            label={roomName(room)}
            unread={room.unread}
            onPick={onPick}
          >
            <MessagesSquare className="size-4 shrink-0" />
          </RoomLink>
        ))}
      {channels.length ? (
        <Group label="Channels">
          {channels.map((room) => (
            <RoomLink
              key={room.id}
              href={hrefOf(projectId, room)}
              label={room.name}
              unread={room.unread}
              onPick={onPick}
            >
              <Hash className="size-4 shrink-0" />
            </RoomLink>
          ))}
        </Group>
      ) : null}
    </>
  );
}
