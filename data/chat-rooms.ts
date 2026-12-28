import "server-only";

import { cache } from "react";

import type { Rooms } from "@/components/admin/chat/room-list";
import type { Viewer } from "@/data/auth";
import { getChannelUnread } from "@/data/notifications";
import { getTeamDirectory } from "@/data/team";
import { getChannels, getRemovedPeople, isInTeamChat } from "@/data/team-chat";
import type { ChannelPerson, ChatManage } from "@/lib/chat/channels";
import type { ChatRoomId } from "@/lib/chat/messages";
import { runsThings } from "@/lib/team/records";
import { canSee } from "@/lib/team/tabs";

async function getChannelAccounts(viewer: Viewer): Promise<ChannelPerson[]> {
  const members = await getTeamDirectory(viewer);
  return members
    .filter((member) => member.isActive)
    .map((member) => ({
      id: member.id,
      name: member.fullName,
      photo: member.photo,
      hasChat: canSee(member, "chat"),
      superAdmin: runsThings(member.role),
    }));
}

export const getRooms = cache(async (viewer: Viewer): Promise<Rooms> => {
  const [channels, unread, accounts, team] = await Promise.all([
    getChannels(),
    getChannelUnread(),
    viewer.role === "owner" ? getChannelAccounts(viewer) : null,
    canSee(viewer, "chat") && isInTeamChat(),
  ]);
  return {
    team,
    channels,
    unread,
    accounts,
    me: viewer.id,
  };
});

// null for everyone but the Super Admin.
export async function getChatManage(
  room: ChatRoomId,
  rooms: Rooms,
  ownList = false,
  // A client who was taken out is kept on the removed list, also of a channel with its own list.
  withClient = false,
): Promise<ChatManage | null> {
  if (!rooms.accounts) return null;
  return {
    ownList,
    superAdmins: rooms.accounts
      .filter((person) => person.superAdmin)
      .map((person) => person.id),
    removed: ownList && !withClient ? [] : await getRemovedPeople(room),
  };
}
