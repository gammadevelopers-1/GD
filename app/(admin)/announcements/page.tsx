import type { Metadata } from "next";

import { AnnouncementsScreen } from "@/components/admin/announcements/announcements-screen";
import { ReadAll } from "@/components/admin/announcements/strip";
import { requireViewer } from "@/data/auth";
import { getAnnouncements } from "@/data/office";

export const metadata: Metadata = { title: "Announcements" };

export default async function AnnouncementsPage() {
  const viewer = await requireViewer();
  const { announcements, team } = await getAnnouncements(viewer);
  return (
    <div className="mx-auto max-w-6xl">
      <ReadAll />
      <AnnouncementsScreen
        announcements={announcements}
        team={team}
        owner={viewer.role === "owner"}
      />
    </div>
  );
}
