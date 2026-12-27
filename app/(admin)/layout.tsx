import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AdminShell } from "@/components/admin/admin-shell";
import { RefreshOld } from "@/components/admin/ahead";
import { OnlinePing } from "@/components/admin/online-ping";
import { PushSetup } from "@/components/admin/push-prompt";
import { RouteNotice } from "@/components/admin/route-notice";
import { AskHost } from "@/components/admin/sales/ask-host";
import {
  ShellAccount,
  ShellAnnouncement,
  ShellBell,
  ShellChat,
  ShellLight,
  ShellProjects,
  ShellSoon,
  ShellTasks,
} from "@/components/admin/shell-header";
import { requireViewer } from "@/data/auth";
import { canSee, canSeeSales } from "@/lib/team/tabs";
import { readTheme, THEME_COOKIE } from "@/lib/theme";
import { pushKey } from "@/lib/notifications/push";

export const metadata: Metadata = {
  manifest: "/portal.webmanifest",
  appleWebApp: { capable: true, title: "Gamma Developers" },
};

export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [viewer, cookieStore] = await Promise.all([requireViewer(), cookies()]);
  const alerts = canSee(viewer, "sales_today");
  const meetings = canSee(viewer, "sales_meetings");
  const about = [
    ...(alerts ? (["today"] as const) : []),
    ...(meetings ? (["action"] as const) : []),
  ];
  const defaultSidebarOpen =
    cookieStore.get("sidebar_state")?.value !== "false";

  return (
    <AdminShell
      viewer={viewer}
      bell={<ShellBell viewer={viewer} />}
      notice={<ShellAnnouncement />}
      chat={canSee(viewer, "chat") ? <ShellChat /> : null}
      counts={{
        projects: <ShellTasks />,
        sales_today: alerts ? (
          <ShellLight who={viewer.id} place="tab" about={["today"]} />
        ) : null,
        sales_meetings: meetings ? (
          <ShellLight who={viewer.id} place="tab" about={["action"]} />
        ) : null,
      }}
      lights={{
        Sales: about.length ? (
          <ShellLight who={viewer.id} place="group" about={about} />
        ) : null,
        menu: about.length ? (
          <ShellLight who={viewer.id} place="menu" about={about} />
        ) : null,
      }}
      projects={canSee(viewer, "projects") ? <ShellProjects /> : null}
      account={<ShellAccount viewer={viewer} />}
      defaultSidebarOpen={defaultSidebarOpen}
      closedGroups={[
        "projects_nav",
        "company_nav",
        "employees_nav",
        "sales_nav",
      ].filter((name) => cookieStore.get(name)?.value === "closed")}
      defaultTheme={readTheme(cookieStore.get(THEME_COOKIE)?.value)}
    >
      <OnlinePing />
      <RefreshOld />
      <PushSetup pushKey={pushKey()} />
      <RouteNotice />
      {about.length ? <ShellSoon /> : null}
      {canSeeSales(viewer) ? <AskHost /> : null}
      {children}
    </AdminShell>
  );
}
