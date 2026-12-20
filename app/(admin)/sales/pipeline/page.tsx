import type { Metadata } from "next";

import { PipelineScreen } from "@/components/admin/sales/pipeline-screen";
import { getBoard, getSalesOptions, requireSales } from "@/data/sales";
import { readFilters } from "@/lib/sales/filters";

export const metadata: Metadata = { title: "Pipeline" };

export default async function PipelinePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = { ...readFilters(await searchParams), stage: null };
  const [{ access }, board, options] = await Promise.all([
    requireSales(),
    getBoard(filters),
    getSalesOptions(),
  ]);

  return (
    <PipelineScreen
      board={board}
      filters={filters}
      options={options}
      now={new Date().getTime()}
      canImport={access.setup}
    />
  );
}
