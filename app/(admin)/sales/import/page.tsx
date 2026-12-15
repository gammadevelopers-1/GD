import type { Metadata } from "next";

import { ImportScreen } from "@/components/admin/sales/import-screen";
import { getImports, getSalesOptions, requireSales } from "@/data/sales";
import { isUuid } from "@/lib/projects/validation";

export const metadata: Metadata = { title: "Import leads" };

export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ viewer }, query] = await Promise.all([
    requireSales("setup"),
    searchParams,
  ]);
  const [options, runs] = await Promise.all([getSalesOptions(), getImports()]);
  const campaign =
    typeof query.campaign === "string" &&
    isUuid(query.campaign) &&
    options.campaigns.some((item) => item.id === query.campaign)
      ? query.campaign
      : "";

  return (
    <ImportScreen
      options={options}
      runs={runs}
      viewerId={viewer.id}
      campaignId={campaign}
    />
  );
}
