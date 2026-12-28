import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ChannelRoom } from "@/components/admin/chat/channel-room";
import { ClientRoomPicker } from "@/components/portal/work/client-rooms";
import { openClientProject } from "@/data/client-portal";
import { getChatPeople, getMessages } from "@/data/team-chat";
import { channelRoom } from "@/lib/chat/messages";
import { clientPage } from "@/lib/clients/pages";
import { roomName } from "@/lib/clients/work";

export const metadata: Metadata = { title: "Chat" };

type Props = { params: Promise<{ projectId: string; channelId: string }> };

export default async function ClientRoomPage({ params }: Props) {
  const { projectId, channelId } = await params;
  const { viewer, work } = await openClientProject(projectId);
  const room = work.rooms.find((item) => item.id === channelId);
  if (!room) redirect(clientPage(projectId, "/chat"));
  const [{ messages, hasEarlier }, people] = await Promise.all([
    getMessages(room.id),
    getChatPeople(channelRoom(room.id)),
  ]);

  return (
    <ChannelRoom
      key={room.id}
      channelId={room.id}
      title={roomName(room)}
      before={<ClientRoomPicker projectId={projectId} rooms={work.rooms} />}
      me={viewer.id}
      people={people}
      initial={messages}
      hasEarlier={hasEarlier}
      search="chat"
      className="flex-1"
    />
  );
}
