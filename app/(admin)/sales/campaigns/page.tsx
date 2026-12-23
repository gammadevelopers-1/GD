import type { Metadata } from "next";

import { CampaignsScreen } from "@/components/admin/sales/campaigns-screen";
import { getCampaigns, getSalesOptions, requireSales } from "@/data/sales";

export const metadata: Metadata = { title: "Campaigns" };

export default async function CampaignsPage() {
  const { access } = await requireSales("use", "sales_campaigns");
  const [campaigns, options] = await Promise.all([
    getCampaigns(),
    access.setup ? getSalesOptions() : null,
  ]);

  return (
    <CampaignsScreen
      campaigns={campaigns}
      profiles={options?.profiles ?? []}
      canEdit={access.setup}
    />
  );
}
