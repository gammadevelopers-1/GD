import type { Metadata } from "next";

import {
  DashboardScreen,
  RANGES,
} from "@/components/admin/sales/dashboard-screen";
import { getSalesDashboard, getSalesOptions, requireSales } from "@/data/sales";
import { addDays } from "@/lib/booking/schedule";

export const metadata: Metadata = { title: "Sales dashboard" };

export default async function SalesDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const [, params, { today, profiles }] = await Promise.all([
    requireSales("review"),
    searchParams,
    getSalesOptions(),
  ]);
  const range = RANGES.find((item) => item.value === params.range) ?? RANGES[1];
  const data = await getSalesDashboard(
    range.days ? addDays(today, -range.days) : null,
  );

  return <DashboardScreen data={data} range={range} profiles={profiles} />;
}
