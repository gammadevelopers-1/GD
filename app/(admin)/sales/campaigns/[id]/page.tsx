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
  const [{ access }, { id }, query] = await Promise.all([
    requireSales(),
    params,
    searchParams,
  ]);
  if (!isUuid(id)) notFound();
  const filters = { ...readFilters(query), campaign: null };
  const sort = readSort(query);
  const page = readPage(query);
  const size = readSize(query);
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
      page={page}
      size={size}
      sort={sort}
      filters={filters}
      options={options}
      now={new Date().getTime()}
      canRemove={access.setup}
      canImport={access.setup}
    />
  );
}
