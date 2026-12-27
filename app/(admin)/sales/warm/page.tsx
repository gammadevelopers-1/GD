import type { Metadata } from "next";

import { WarmScreen } from "@/components/admin/sales/warm-screen";
import { getSalesOptions, getWarmLeads, requireSales } from "@/data/sales";
import { PAGE_SIZE, readFilters, readPage } from "@/lib/sales/filters";

export const metadata: Metadata = { title: "Warm leads" };

export default async function WarmLeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ access }, query] = await Promise.all([
    requireSales("use", "sales_warm"),
    searchParams,
  ]);
  const read = readFilters(query);
  const filters = {
    ...read,
    temperature: null,
    owner: access.owner ? read.owner : null,
  };
  const page = readPage(query);
  const [leads, options] = await Promise.all([
    getWarmLeads(filters, (page - 1) * PAGE_SIZE),
    getSalesOptions(),
  ]);

  return (
    <WarmScreen
      leads={leads.rows}
      total={leads.total}
      overdue={leads.overdue}
      page={page}
      filters={filters}
      options={options}
      everyone={access.owner}
    />
  );
}
