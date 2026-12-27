import { Suspense } from "react";
import { AccountMenu } from "@/components/admin/account-menu";
import { AnnouncementStrip } from "@/components/admin/announcements/strip";
import { NotificationBell } from "@/components/admin/notification-bell";
import { NavCount } from "@/components/admin/nav-count";
import { ResultWatch } from "@/components/admin/sales/ask-host";
import {
  MeetingLight,
  MeetingSoon,
} from "@/components/admin/sales/meeting-light";
import { ChatButton } from "@/components/admin/top-bar";
import { ProjectNav } from "@/components/admin/work/project-nav";
import {
  getMessageInbox,
  getMyNotifications,
  getTaskUnread,
} from "@/data/notifications";
import { getNewAnnouncements } from "@/data/office";
import { getSoon } from "@/data/sales";
import { getProjectNav } from "@/data/work";
import { createClient } from "@/lib/supabase/server";
import type { Viewer } from "@/data/auth";

const EMPTY_INBOX = { items: [], unread: 0, stamp: null, tags: [], at: null };

async function InboxBell({ viewer }: { viewer: Viewer }) {
  const inbox = await getMyNotifications(viewer);
  return <NotificationBell inbox={inbox} />;
}

async function AccountFace({ viewer }: { viewer: Viewer }) {
  if (!viewer.avatarPath)
    return <AccountMenu viewer={viewer} avatarUrl={null} />;

  const supabase = await createClient();
  const { data } = await supabase.storage
    .from("app-avatars")
    .createSignedUrl(viewer.avatarPath, 60 * 60);

  return <AccountMenu viewer={viewer} avatarUrl={data?.signedUrl ?? null} />;
}

export function ShellBell({ viewer }: { viewer: Viewer }) {
  return (
    <Suspense fallback={<NotificationBell inbox={EMPTY_INBOX} />}>
      <InboxBell viewer={viewer} />
    </Suspense>
  );
}

async function ChatCount() {
  const { chatUnread } = await getMessageInbox();
  return <ChatButton unread={chatUnread} />;
}

async function TaskCount() {
  const { tasksUnread } = await getMessageInbox();
  return <NavCount count={tasksUnread} />;
}

export function ShellTasks() {
  return (
    <Suspense fallback={null}>
      <TaskCount />
    </Suspense>
  );
}

type Light = Pick<
  React.ComponentProps<typeof MeetingLight>,
  "place" | "about" | "who"
>;

async function SalesLight(props: Light) {
  const found = await getSoon();
  return found ? <MeetingLight {...found} {...props} /> : null;
}

export function ShellLight(props: Light) {
  return (
    <Suspense fallback={null}>
      <SalesLight {...props} />
    </Suspense>
  );
}

async function NextMeeting() {
  const found = await getSoon();
  return found ? (
    <>
      <MeetingSoon {...found} />
      <ResultWatch {...found} />
    </>
  ) : null;
}

export function ShellSoon() {
  return (
    <Suspense fallback={null}>
      <NextMeeting />
    </Suspense>
  );
}

async function ProjectRows() {
  const projects = await getProjectNav(await getTaskUnread());
  return <ProjectNav projects={projects} />;
}

export function ShellProjects() {
  return (
    <Suspense fallback={null}>
      <ProjectRows />
    </Suspense>
  );
}

export function ShellChat() {
  return (
    <Suspense fallback={<ChatButton unread={0} />}>
      <ChatCount />
    </Suspense>
  );
}

export function ShellAccount({ viewer }: { viewer: Viewer }) {
  return (
    <Suspense fallback={<AccountMenu viewer={viewer} avatarUrl={null} />}>
      <AccountFace viewer={viewer} />
    </Suspense>
  );
}

async function NewAnnouncement() {
  return <AnnouncementStrip waiting={await getNewAnnouncements()} />;
}

export function ShellAnnouncement() {
  return (
    <Suspense fallback={null}>
      <NewAnnouncement />
    </Suspense>
  );
}
