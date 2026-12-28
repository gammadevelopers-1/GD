import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FolderKanban } from "lucide-react";

import { AheadLink } from "@/components/admin/ahead";
import { CanChangeHere } from "@/components/admin/can-change";
import { ChannelMenu } from "@/components/admin/chat/channel-dialog";
import { ChannelRoom } from "@/components/admin/chat/channel-room";
import { RoomPicker } from "@/components/admin/chat/room-list";
import { Button } from "@/components/ui/button";
import { requireViewer } from "@/data/auth";
import { getChatManage, getRooms } from "@/data/chat-rooms";
import { getChannels, getChatPeople, getMessages } from "@/data/team-chat";
import { channelRoom } from "@/lib/chat/messages";
import { isUuid } from "@/lib/projects/validation";
import { canChange } from "@/lib/team/tabs";

type Props = { params: Promise<{ channelId: string }> };

const findChannel = async (id: string) =>
  isUuid(id)
    ? (await getChannels()).find((channel) => channel.id === id)
    : undefined;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const channel = await findChannel((await params).channelId);
  return { title: channel?.name ?? "Chat" };
}

export default async function ChannelPage({ params }: Props) {
  const viewer = await requireViewer();
  const { channelId } = await params;
  const channel = await findChannel(channelId);
  if (!channel) notFound();
  const [{ messages, hasEarlier }, people, rooms] = await Promise.all([
    getMessages(channelId),
    getChatPeople(channelRoom(channelId)),
    getRooms(viewer),
  ]);
  const { project, ownList } = channel;
  const manage = await getChatManage(
    channelRoom(channelId),
    rooms,
    ownList,
    Boolean(project),
  );

  return (
    <CanChangeHere on={canChange(viewer, project ? "projects" : "chat")}>
      <ChannelRoom
        key={channelId}
        channelId={channelId}
        title={
          !project
            ? channel.name
            : ownList
              ? `${project.name}, ${channel.name}`
              : `${project.name} client chat`
        }
        before={<RoomPicker rooms={rooms} />}
        actions={
          <>
            {project ? (
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="max-md:h-10"
                aria-label="Open the project"
              >
                <AheadLink href={`/tasks/projects/${project.id}`}>
                  <FolderKanban />
                  <span className="max-sm:hidden">Project</span>
                </AheadLink>
              </Button>
            ) : null}
            {ownList && rooms.accounts ? (
              <ChannelMenu
                channel={channel}
                accounts={rooms.accounts}
                me={viewer.id}
              />
            ) : null}
          </>
        }
        me={viewer.id}
        owner={viewer.role === "owner"}
        manage={manage}
        people={people}
        initial={messages}
        hasEarlier={hasEarlier}
        className="flex-1"
      />
    </CanChangeHere>
  );
}
