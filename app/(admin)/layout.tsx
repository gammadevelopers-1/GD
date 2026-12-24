import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AdminShell } from "@/components/admin/admin-shell";
import { RefreshOld } from "@/components/admin/ahead";
import { OnlinePing } from "@/components/admin/online-ping";
import { PushSetup } from "@/components/admin/push-prompt";
import { RouteNotice } from "@/components/admin/route-notice";
import {
  ShellAccount,
  ShellBell,
  ShellChat,
  ShellTasks,
} from "@/components/admin/shell-header";
import { requireViewer } from "@/data/auth";
import { canSee } from "@/lib/team/tabs";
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
  const defaultSidebarOpen =
    cookieStore.get("sidebar_state")?.value !== "false";

  return (
    <AdminShell
      viewer={viewer}
      bell={<ShellBell viewer={viewer} />}
      chat={canSee(viewer, "chat") ? <ShellChat /> : null}
      counts={{ projects: <ShellTasks /> }}
      account={<ShellAccount viewer={viewer} />}
      defaultSidebarOpen={defaultSidebarOpen}
      defaultSalesOpen={cookieStore.get("sales_nav")?.value !== "closed"}
      defaultTheme={readTheme(cookieStore.get(THEME_COOKIE)?.value)}
    >
      <OnlinePing />
      <RefreshOld />
      <PushSetup pushKey={pushKey()} />
      <RouteNotice />
      {children}
    </AdminShell>
  );
}
