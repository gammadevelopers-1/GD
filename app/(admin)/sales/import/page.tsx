import type { Metadata } from "next";

import { ImportScreen } from "@/components/admin/sales/import-screen";
import { getImports, getSalesOptions, requireSales } from "@/data/sales";

export const metadata: Metadata = { title: "Import leads" };

export default async function ImportPage() {
  const { viewer } = await requireSales("setup");
  const [options, runs] = await Promise.all([getSalesOptions(), getImports()]);

  return <ImportScreen options={options} runs={runs} viewerId={viewer.id} />;
}
