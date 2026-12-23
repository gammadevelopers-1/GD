import type { Metadata } from "next";

import { JobsScreen } from "@/components/admin/sales/jobs-screen";
import { getJobs, requireSales } from "@/data/sales";
import { readPage } from "@/lib/sales/filters";
import { readJobFilters } from "@/lib/sales/jobs";

export const metadata: Metadata = { title: "Remote jobs" };

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const filters = readJobFilters(query);
  const page = readPage(query);
  await requireSales("use", "sales_jobs");
  const list = await getJobs(filters, page);

  return (
    <JobsScreen
      list={list}
      filters={filters}
      page={page}
      now={new Date().getTime()}
    />
  );
}
