"use client";

import { useCallback, useState } from "react";
import { UsersRound } from "lucide-react";

import {
  loadChannelMessages,
  loadEarlierChannelMessages,
  loadEarlierTeamMessages,
  loadTeamMessages,
  markChatRead,
  sendChannelMessage,
  sendTeamMessage,
} from "@/app/(admin)/chat/actions";
import { ChatRoom } from "@/components/admin/chat/chat-room";
import { Face } from "@/components/admin/work/face";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  channelRoom,
  type ChatDraft,
  type ChatMessage,
} from "@/lib/chat/messages";
import type { ChatPerson } from "@/lib/chat/people";

const seenFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Karachi",
});

const lastSeen = (time: string | null) =>
  time ? seenFormat.format(new Date(time)) : null;

// Team chat (no channel id), a team channel or a client chat.
export function ChannelRoom({
  channelId,
  title,
  heading = "h1",
  before,
  actions,
  me,
  owner = false,
  people,
  initial,
  hasEarlier,
  searchable = true,
  open,
  className,
}: {
  channelId: string | null;
  title: string;
  heading?: "h1" | "h2";
  before?: React.ReactNode;
  actions?: React.ReactNode;
  me: string;
  owner?: boolean;
  people: ChatPerson[];
  initial: ChatMessage[];
  hasEarlier: boolean;
  searchable?: boolean;
  open?: boolean;
  className?: string;
}) {
  const [search, setSearch] = useState("");
  const room = channelId ? channelRoom(channelId) : "team";
  const load = useCallback(
    (since: string | null) =>
      channelId
        ? loadChannelMessages(channelId, since)
        : loadTeamMessages(since),
    [channelId],
  );
  const loadEarlier = useCallback(
    (time: string) =>
      channelId
        ? loadEarlierChannelMessages(channelId, time)
        : loadEarlierTeamMessages(time),
    [channelId],
  );
  const markRead = useCallback(() => markChatRead(room), [room]);

  return (
    <ChatRoom
      title={title}
      heading={heading}
      before={before}
      room={room}
      open={open}
      me={me}
      owner={owner}
      initial={initial}
      hasEarlier={hasEarlier}
      load={load}
      loadEarlier={loadEarlier}
      sendMessage={(draft: ChatDraft) =>
        channelId
          ? sendChannelMessage(channelId, draft)
          : sendTeamMessage(draft)
      }
      markRead={markRead}
      scope={
        searchable
          ? {
              label: title,
              placeholder: "Search messages",
              value: search,
              search: setSearch,
            }
          : undefined
      }
      className={className}
      crowd={people}
      people={(crowd) => (
        <>
          <PeopleList crowd={crowd} me={me} />
          {actions}
        </>
      )}
    />
  );
}

function PeopleList({ crowd, me }: { crowd: ChatPerson[]; me: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="max-md:h-10"
          aria-label={`${crowd.length} people in this chat`}
        >
          <UsersRound />
          {crowd.length}
          <span className="max-sm:hidden">
            {crowd.length === 1 ? "person" : "people"}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={12}
        className="max-h-80 w-72 overflow-y-auto p-2"
      >
        <ul>
          {[...crowd]
            .sort((a, b) => Number(b.online) - Number(a.online))
            .map((person) => (
              <li
                key={person.id}
                className="flex items-center gap-2.5 px-2 py-1.5 text-sm"
              >
                <Face
                  big
                  name={person.name}
                  photo={person.photo}
                  online={person.online}
                />
                <span className="min-w-0 flex-1 truncate">
                  {person.id === me ? "You" : person.name}
                </span>
                <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                  {person.online ? "Online" : lastSeen(person.seenAt)}
                </span>
              </li>
            ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
