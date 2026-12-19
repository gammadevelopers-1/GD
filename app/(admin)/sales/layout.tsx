import { forbidden } from "next/navigation";
import { DatabaseZap } from "lucide-react";

import { EmptyState } from "@/components/admin/empty-state";
import { requireViewer } from "@/data/auth";
import { getSalesAccess } from "@/data/sales";

export default async function SalesLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [viewer, access] = await Promise.all([
    requireViewer(),
    getSalesAccess(),
  ]);

  if (!access.ready && viewer.role === "owner")
    return (
      <EmptyState
        icon={DatabaseZap}
        title="Sales is not set up on this database"
        description="Run supabase/migrations/202612140001_sales.sql in the Supabase SQL editor, then reload this page."
      />
    );
  if (!access.use) forbidden();
  return (
    <div data-sales className="contents">
      {children}
    </div>
  );
}
