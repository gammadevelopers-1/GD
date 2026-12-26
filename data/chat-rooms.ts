import "server-only";

import { cache } from "react";

import type { Rooms } from "@/components/admin/chat/room-list";
import type { Viewer } from "@/data/auth";
import { getChannelUnread } from "@/data/notifications";
import { getTeamDirectory } from "@/data/team";
import { getChannels } from "@/data/team-chat";
import type { ChannelPerson } from "@/lib/chat/channels";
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
    }));
}

export const getRooms = cache(async (viewer: Viewer): Promise<Rooms> => {
  const [channels, unread, accounts] = await Promise.all([
    getChannels(),
    getChannelUnread(),
    viewer.role === "owner" ? getChannelAccounts(viewer) : null,
  ]);
  return {
    team: canSee(viewer, "chat"),
    channels,
    unread,
    accounts,
    me: viewer.id,
  };
});
