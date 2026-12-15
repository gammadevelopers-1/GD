import type { Metadata } from "next";

import { CampaignsScreen } from "@/components/admin/sales/campaigns-screen";
import { getCampaigns, requireSales } from "@/data/sales";

export const metadata: Metadata = { title: "Campaigns" };

export default async function CampaignsPage() {
  const { access } = await requireSales();
  const campaigns = await getCampaigns();

  return <CampaignsScreen campaigns={campaigns} canEdit={access.setup} />;
}
