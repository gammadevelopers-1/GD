"use client";

import { useCallback, useState } from "react";
import { Search } from "lucide-react";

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
import { PeopleList } from "@/components/admin/chat/people-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ChatManage } from "@/lib/chat/channels";
import {
  channelRoom,
  type ChatDraft,
  type ChatMessage,
} from "@/lib/chat/messages";
import type { ChatPerson } from "@/lib/chat/people";
import { useCurrentScope } from "@/lib/hooks/use-search-scope";

// Team chat (no channel id), a team channel or a client chat.
export function ChannelRoom({
  channelId,
  title,
  heading = "h1",
  before,
  actions,
  me,
  owner = false,
  manage = null,
  people,
  initial,
  hasEarlier,
  search: place = "top bar",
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
  // Set for the Super Admin, who can take people out of the chat.
  manage?: ChatManage | null;
  people: ChatPerson[];
  initial: ChatMessage[];
  hasEarlier: boolean;
  // The client page has no top bar, so its search is inside the chat.
  search?: "top bar" | "chat";
  open?: boolean;
  className?: string;
}) {
  const [search, setSearch] = useState("");
  const [finding, setFinding] = useState(false);
  const inChat = place === "chat";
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
      scope={{
        label: title,
        placeholder: "Search messages",
        value: search,
        search: (text) => {
          setSearch(text);
          if (!text) setFinding(false);
        },
      }}
      below={
        inChat && finding ? (
          <FindBox
            value={search}
            onChange={setSearch}
            onClose={() => {
              setSearch("");
              setFinding(false);
            }}
          />
        ) : null
      }
      className={className}
      crowd={people}
      people={(crowd) => (
        <>
          {inChat ? (
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Search messages"
              aria-expanded={finding}
              className="size-10 md:size-8"
              onClick={() => {
                setSearch("");
                setFinding(!finding);
              }}
            >
              <Search />
            </Button>
          ) : null}
          <PeopleList
            crowd={crowd}
            me={me}
            room={room}
            title={title}
            manage={manage}
          />
          {actions}
        </>
      )}
    />
  );
}

function FindBox({
  value,
  onChange,
  onClose,
}: {
  value: string;
  onChange: (text: string) => void;
  onClose: () => void;
}) {
  const scope = useCurrentScope();
  return (
    <div role="search" className="relative shrink-0 px-3 py-2 sm:px-4">
      <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-6 size-4 -translate-y-1/2 sm:left-7" />
      <Input
        autoFocus
        type="search"
        aria-label="Search messages"
        placeholder="Search messages"
        maxLength={80}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
          if (event.key !== "Enter" || !scope?.hits) return;
          const next = (scope.at ?? 0) + (event.shiftKey ? -1 : 1);
          if (scope.hits[next]) scope.goTo?.(next);
        }}
        className="h-10 pl-9 md:h-9 [&::-webkit-search-cancel-button]:hidden"
      />
    </div>
  );
}
