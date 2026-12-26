import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ChannelRoom } from "@/components/admin/chat/channel-room";
import { RoomPicker } from "@/components/admin/chat/room-list";
import { requireTab } from "@/data/auth";
import { getChatManage, getRooms } from "@/data/chat-rooms";
import { getChatPeople, getMessages } from "@/data/team-chat";
import { roomHref } from "@/lib/chat/messages";

export const metadata: Metadata = { title: "Team chat" };

export default async function ChatPage() {
  const viewer = await requireTab("chat");
  const [{ messages, hasEarlier }, people, rooms] = await Promise.all([
    getMessages(null),
    getChatPeople("team"),
    getRooms(viewer),
  ]);

  if (!rooms.team) {
    if (rooms.channels.length) redirect(roomHref(rooms.channels[0].id));
    return (
      <p className="text-muted-foreground m-auto px-6 text-sm">
        You are not in any chat.
      </p>
    );
  }
  const manage = await getChatManage("team", rooms);

  return (
    <ChannelRoom
      channelId={null}
      title="Team chat"
      before={<RoomPicker rooms={rooms} />}
      me={viewer.id}
      owner={viewer.role === "owner"}
      manage={manage}
      people={people}
      initial={messages}
      hasEarlier={hasEarlier}
      className="flex-1"
    />
  );
}
