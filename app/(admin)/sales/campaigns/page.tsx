import type { Metadata } from "next";

import { CampaignsScreen } from "@/components/admin/sales/campaigns-screen";
import { getCampaigns, getSalesOptions, requireSales } from "@/data/sales";
import { uuidParam } from "@/lib/sales/filters";

export const metadata: Metadata = { title: "Campaigns" };

export default async function CampaignsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ access }, params] = await Promise.all([
    requireSales("use", "sales_campaigns"),
    searchParams,
  ]);
  const who = access.owner ? uuidParam(params.who) : null;
  const [campaigns, options] = await Promise.all([
    getCampaigns(who),
    access.setup ? getSalesOptions() : null,
  ]);

  return (
    <CampaignsScreen
      campaigns={campaigns}
      profiles={options?.profiles ?? []}
      canEdit={access.setup}
      team={access.owner ? (options?.team ?? []) : null}
      who={who}
    />
  );
}
