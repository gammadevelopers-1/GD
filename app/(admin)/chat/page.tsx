import type { Metadata } from "next";

import { TeamChat } from "@/components/admin/chat/team-chat";
import { requireViewer } from "@/data/auth";
import { getChatPeople, getTeamMessages } from "@/data/team-chat";

export const metadata: Metadata = { title: "Team chat" };

export default async function ChatPage() {
  const viewer = await requireViewer();
  const [{ messages, hasEarlier }, people] = await Promise.all([
    getTeamMessages(),
    getChatPeople("team"),
  ]);

  return (
    <div data-sales="page">
      <TeamChat
        me={viewer.id}
        owner={viewer.role === "owner"}
        people={people}
        initial={messages}
        hasEarlier={hasEarlier}
      />
    </div>
  );
}
