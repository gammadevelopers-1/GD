import type { Metadata } from "next";
import { cookies } from "next/headers";

import { SuperAdminShell } from "@/components/super-admin/shell";
import { requireSuperAdmin, superAdminOpen } from "@/data/super-admin";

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
    >
      {children}
    </SuperAdminShell>
  );
}
