import type { Metadata } from "next";

import { AlertsScreen } from "@/components/admin/sales/alerts-screen";
import { getSalesOptions, getToday, requireSales } from "@/data/sales";

export const metadata: Metadata = { title: "Alerts" };

export default async function SalesAlertsPage() {
  const { viewer, access } = await requireSales("use", "sales_today");
  const [data, options] = await Promise.all([getToday(), getSalesOptions()]);

  return (
    <AlertsScreen
      data={data}
      options={options}
      me={viewer.id}
      everyone={viewer.role === "owner"}
      canSetUp={access.setup}
      now={new Date().getTime()}
    />
  );
}
