import type { Metadata } from "next";

import { TodayScreen } from "@/components/admin/sales/today-screen";
import { getSalesOptions, getToday, requireSales } from "@/data/sales";

export const metadata: Metadata = { title: "Sales today" };

export default async function SalesTodayPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const everyone = (await searchParams).view === "everyone";
  const [{ access }, data, options] = await Promise.all([
    requireSales(),
    getToday(!everyone),
    getSalesOptions(),
  ]);

  return (
    <TodayScreen
      data={data}
      options={options}
      everyone={everyone}
      canSetUp={access.setup}
      now={new Date().getTime()}
    />
  );
}
