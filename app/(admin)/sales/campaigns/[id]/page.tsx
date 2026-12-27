import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LeadsScreen } from "@/components/admin/sales/leads-screen";
import {
  getCampaigns,
  getLeads,
  getSalesOptions,
  requireSales,
} from "@/data/sales";
import { isUuid } from "@/lib/projects/validation";
import { readFilters, readPage, readSize, readSort } from "@/lib/sales/filters";

export const metadata: Metadata = { title: "Campaign" };

export default async function CampaignPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const filters = {
    ...readFilters(query),
    campaign: null,
    owner: null,
    follow: null,
  };
  const sort = readSort(query);
  const page = readPage(query);
  const size = readSize(query);
  const { access } = await requireSales("use", "sales_campaigns");
  const [campaigns, leads, options] = await Promise.all([
    getCampaigns(),
    getLeads({ ...filters, campaign: id }, sort, (page - 1) * size, size),
    getSalesOptions(),
  ]);
  const campaign = campaigns.find((item) => item.id === id);
  if (!campaign) notFound();

  return (
    <LeadsScreen
      campaign={campaign}
      leads={leads.rows}
      total={leads.total}
      dormant={leads.dormant}
      page={page}
      size={size}
      sort={sort}
      filters={filters}
      options={options}
      canRemove={access.setup}
      canImport={access.setup}
    />
  );
}
