import type { Metadata } from "next";

import { AnnouncementsScreen } from "@/components/admin/announcements/announcements-screen";
import { ReadAll } from "@/components/admin/announcements/strip";
import { requireViewer } from "@/data/auth";
import { getAnnouncementPeople, getAnnouncements } from "@/data/office";
import { todayDay } from "@/lib/work/tasks";

export const metadata: Metadata = { title: "Announcements" };

export default async function AnnouncementsPage() {
  const viewer = await requireViewer();
  const people = await getAnnouncementPeople(viewer);
  return (
    <div className="mx-auto max-w-6xl">
      <ReadAll />
      <AnnouncementsScreen
        announcements={await getAnnouncements(people)}
        people={people.filter((person) => person.id !== viewer.id)}
        owner={viewer.role === "owner"}
        today={todayDay()}
      />
    </div>
  );
}
