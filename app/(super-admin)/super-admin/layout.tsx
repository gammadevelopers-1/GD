import type { Metadata } from "next";
import { cookies } from "next/headers";

import { SuperAdminShell } from "@/components/super-admin/shell";
import { requireSuperAdmin, superAdminOpen } from "@/data/super-admin";
import { readTheme, THEME_COOKIE } from "@/lib/theme";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Super admin",
  robots: { index: false, follow: false },
};

export default async function SuperAdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  await requireSuperAdmin();
  const cookieStore = await cookies();

  return (
    <SuperAdminShell
      loginOff={superAdminOpen()}
      defaultOpen={cookieStore.get("sidebar_state")?.value !== "false"}
      defaultTheme={readTheme(cookieStore.get(THEME_COOKIE)?.value)}
    >
      {children}
    </SuperAdminShell>
  );
}
