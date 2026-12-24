"use client";

import { useState } from "react";
import { UsersRound } from "lucide-react";
import {
  loadEarlierTeamMessages,
  loadTeamMessages,
  markChatRead,
  sendTeamMessage,
} from "@/app/(admin)/chat/actions";
import { ChatRoom } from "@/components/admin/chat/chat-room";
import { Face } from "@/components/admin/work/face";
import { Button } from "@/components/ui/button";
import { FULL_BLEED } from "@/lib/admin-ui";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { ChatPerson } from "@/lib/chat/people";
import type { TaskMessage } from "@/lib/work/tasks";

const seenFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Karachi",
});

const readTeamChat = () => markChatRead("team");

const lastSeen = (time: string | null) =>
  time ? seenFormat.format(new Date(time)) : null;

export function TeamChat({
  me,
  owner,
  people,
  initial,
  hasEarlier,
}: {
  me: string;
  owner: boolean;
  people: ChatPerson[];
  initial: TaskMessage[];
  hasEarlier: boolean;
}) {
  const [search, setSearch] = useState("");
  return (
    <ChatRoom
      title="Team chat"
      heading="h1"
      room="team"
      me={me}
      owner={owner}
      initial={initial}
      hasEarlier={hasEarlier}
      load={loadTeamMessages}
      loadEarlier={loadEarlierTeamMessages}
      sendMessage={sendTeamMessage}
      markRead={readTeamChat}
      scope={{
        label: "Team chat",
        placeholder: "Search messages",
        value: search,
        search: setSearch,
      }}
      className={FULL_BLEED}
      crowd={people}
      people={(people) => (
        <Popover>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="sm">
              <UsersRound />
              {people.length} people
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            collisionPadding={12}
            className="max-h-80 w-72 overflow-y-auto p-2"
          >
            <ul>
              {[...people]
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
      )}
    />
  );
}
