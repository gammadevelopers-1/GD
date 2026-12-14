import { cookies } from "next/headers";
import { AdminShell } from "@/components/admin/admin-shell";
import { RouteNotice } from "@/components/admin/route-notice";
import { ShellAccount, ShellBell } from "@/components/admin/shell-header";
import { requireViewer } from "@/data/auth";
import { getSalesAccess } from "@/data/sales";

export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const viewer = await requireViewer();
  const [sales, cookieStore] = await Promise.all([getSalesAccess(), cookies()]);
  const defaultSidebarOpen =
    cookieStore.get("sidebar_state")?.value !== "false";

  return (
    <AdminShell
      viewer={viewer}
      sales={sales}
      bell={<ShellBell viewer={viewer} />}
      account={<ShellAccount viewer={viewer} />}
      defaultSidebarOpen={defaultSidebarOpen}
    >
      <RouteNotice />
      {children}
    </AdminShell>
  );
}
