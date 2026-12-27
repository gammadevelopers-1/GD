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
  const filters = {
    ...readFilters(await searchParams),
    stage: null,
    owner: null,
    follow: null,
  };
  const { access } = await requireSales("use", "sales_pipeline");
  const [board, options] = await Promise.all([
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
