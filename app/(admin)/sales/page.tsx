import type { Metadata } from "next";

import { AlertsScreen } from "@/components/admin/sales/alerts-screen";
import { getSalesOptions, getToday, requireSales } from "@/data/sales";
import { uuidParam } from "@/lib/sales/filters";

export const metadata: Metadata = { title: "Alerts" };

export default async function SalesAlertsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ viewer, access }, params] = await Promise.all([
    requireSales("use", "sales_today"),
    searchParams,
  ]);
  const who = access.owner ? uuidParam(params.who) : null;
  const [data, options] = await Promise.all([getToday(who), getSalesOptions()]);

  return (
    <AlertsScreen
      data={data}
      options={options}
      me={viewer.id}
      everyone={access.owner}
      who={who}
      canSetUp={access.setup}
      now={new Date().getTime()}
    />
  );
}
