import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AdminShell } from "@/components/admin/admin-shell";
import { OnlinePing } from "@/components/admin/online-ping";
import { PushSetup } from "@/components/admin/push-prompt";
import { RouteNotice } from "@/components/admin/route-notice";
import {
  ShellAccount,
  ShellBell,
  ShellChatCount,
} from "@/components/admin/shell-header";
import { requireViewer } from "@/data/auth";
import { getSalesAccess } from "@/data/sales";
import { THEME_COOKIE } from "@/lib/theme";
import { pushKey } from "@/lib/notifications/push";

export const metadata: Metadata = {
  manifest: "/portal.webmanifest",
  appleWebApp: { capable: true, title: "Gamma Developers" },
};

export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [viewer, sales, cookieStore] = await Promise.all([
    requireViewer(),
    getSalesAccess(),
    cookies(),
  ]);
  const defaultSidebarOpen =
    cookieStore.get("sidebar_state")?.value !== "false";

  return (
    <AdminShell
      viewer={viewer}
      sales={sales}
      bell={<ShellBell viewer={viewer} />}
      chatCount={<ShellChatCount viewer={viewer} />}
      account={<ShellAccount viewer={viewer} />}
      defaultSidebarOpen={defaultSidebarOpen}
      defaultTheme={
        cookieStore.get(THEME_COOKIE)?.value === "dark" ? "dark" : "light"
      }
    >
      <OnlinePing />
      <PushSetup pushKey={pushKey()} />
      <RouteNotice />
      {children}
    </AdminShell>
  );
}
