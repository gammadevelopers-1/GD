import { cookies } from "next/headers";
import { Suspense } from "react";

import { NotificationBell } from "@/components/admin/notification-bell";
import { ClientShell } from "@/components/portal/work/client-shell";
import { getClientContracts, openClientProject } from "@/data/client-portal";
import { getMyNotifications } from "@/data/notifications";
import { getPortalProjects, type ClientViewer } from "@/data/portal";
import { waitsForClient } from "@/lib/contracts/contract";
import { pushKey } from "@/lib/notifications/push";
import { readTheme, THEME_COOKIE } from "@/lib/theme";

const EMPTY_INBOX = { items: [], unread: 0, stamp: null, tags: [], at: null };

async function Bell({ viewer }: { viewer: ClientViewer }) {
  return <NotificationBell inbox={await getMyNotifications(viewer)} />;
}

export default async function ClientProjectLayout({
  params,
  children,
}: Readonly<{
  params: Promise<{ projectId: string }>;
  children: React.ReactNode;
}>) {
  const { projectId } = await params;
  const { viewer, work, project } = await openClientProject(projectId);
  const [older, contracts, cookieStore] = await Promise.all([
    getPortalProjects(),
    getClientContracts(project.id),
    cookies(),
  ]);

  return (
    <ClientShell
      viewer={viewer}
      project={project}
      projects={work.projects}
      older={older.map(({ publicId, name }) => ({ id: publicId, name }))}
      unread={work.unread}
      waiting={contracts.filter(waitsForClient).length}
      timezone={work.timezone}
      pushKey={pushKey()}
      bell={
        <Suspense fallback={<NotificationBell inbox={EMPTY_INBOX} />}>
          <Bell viewer={viewer} />
        </Suspense>
      }
      theme={readTheme(cookieStore.get(THEME_COOKIE)?.value)}
      sidebarOpen={cookieStore.get("sidebar_state")?.value !== "false"}
    >
      {children}
    </ClientShell>
  );
}
