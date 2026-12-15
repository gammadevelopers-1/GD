import type { Metadata } from "next";

import { LeadsScreen } from "@/components/admin/sales/leads-screen";
import { getLeads, getSalesOptions, requireSales } from "@/data/sales";
import {
  PAGE_SIZE,
  readFilters,
  readPage,
  readSort,
} from "@/lib/sales/filters";

export const metadata: Metadata = { title: "Leads" };

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access } = await requireSales();
  const params = await searchParams;
  const filters = readFilters(params);
  const sort = readSort(params);
  const page = readPage(params);
  const [leads, options] = await Promise.all([
    getLeads(filters, sort, (page - 1) * PAGE_SIZE),
    getSalesOptions(),
  ]);

  return (
    <LeadsScreen
      leads={leads.rows}
      total={leads.total}
      page={page}
      sort={sort}
      filters={filters}
      options={options}
      now={new Date().getTime()}
      canRemove={access.setup}
      canImport={access.setup}
    />
  );
}
