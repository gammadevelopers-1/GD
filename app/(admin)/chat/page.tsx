import type { Metadata } from "next";

import { ChannelRoom } from "@/components/admin/chat/channel-room";
import { RoomPicker } from "@/components/admin/chat/room-list";
import { requireTab } from "@/data/auth";
import { getRooms } from "@/data/chat-rooms";
import { getChatPeople, getMessages } from "@/data/team-chat";

export const metadata: Metadata = { title: "Team chat" };

export default async function ChatPage() {
  const viewer = await requireTab("chat");
  const [{ messages, hasEarlier }, people, rooms] = await Promise.all([
    getMessages(null),
    getChatPeople("team"),
    getRooms(viewer),
  ]);

  return (
    <ChannelRoom
      channelId={null}
      title="Team chat"
      before={<RoomPicker rooms={rooms} />}
      me={viewer.id}
      owner={viewer.role === "owner"}
      people={people}
      initial={messages}
      hasEarlier={hasEarlier}
      className="flex-1"
    />
  );
}
