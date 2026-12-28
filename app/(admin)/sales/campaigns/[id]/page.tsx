import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import { LeadsScreen } from "@/components/admin/sales/leads-screen";
import {
  getCampaigns,
  getLeads,
  getSalesOptions,
  requireSales,
} from "@/data/sales";
import { isUuid } from "@/lib/projects/validation";
import {
  readFilters,
  readPage,
  readSize,
  readSort,
  SIZE_COOKIE,
} from "@/lib/sales/filters";

export const metadata: Metadata = { title: "Campaign" };

export default async function CampaignPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, query, { access }, jar] = await Promise.all([
    params,
    searchParams,
    requireSales("use", "sales_campaigns"),
    cookies(),
  ]);
  if (!isUuid(id)) notFound();
  const read = readFilters(query);
  const filters = {
    ...read,
    campaign: null,
    owner: access.owner ? read.owner : null,
    follow: null,
  };
  const sort = readSort(query);
  const page = readPage(query);
  const size = readSize(query, jar.get(SIZE_COOKIE)?.value);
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
      stages={leads.stages}
      page={page}
      size={size}
      sort={sort}
      filters={filters}
      options={options}
      canRemove={access.setup}
      canImport={access.setup}
      everyone={access.owner}
    />
  );
}
