"use client";

import { UsersRound } from "lucide-react";
import {
  loadEarlierTeamMessages,
  loadTeamMessages,
  markTeamChatRead,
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
import type { TaskMessage } from "@/lib/work/tasks";

export function TeamChat({
  me,
  owner,
  people,
  initial,
  hasEarlier,
}: {
  me: string;
  owner: boolean;
  people: { id: string; name: string }[];
  initial: TaskMessage[];
  hasEarlier: boolean;
}) {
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
      markRead={markTeamChatRead}
      className="h-[calc(100dvh-6rem)] sm:h-[calc(100dvh-6.5rem)] lg:h-[calc(100dvh-6.75rem)]"
      people={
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
            className="max-h-80 w-60 overflow-y-auto p-2"
          >
            <ul>
              {people.map((person) => (
                <li
                  key={person.id}
                  className="flex items-center gap-2.5 px-2 py-1.5 text-sm"
                >
                  <Face name={person.name} />
                  <span className="truncate">{person.name}</span>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      }
    />
  );
}
