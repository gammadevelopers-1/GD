import type { Metadata } from "next";

import { SettingsScreen } from "@/components/admin/sales/settings-screen";
import { getAccessRows, getSalesOptions, requireSales } from "@/data/sales";
import { SETTINGS_TABS, type SettingsTab } from "@/lib/sales/connect";

export const metadata: Metadata = { title: "Sales settings" };

export default async function SalesSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { viewer } = await requireSales("setup");
  const [params, options, rows] = await Promise.all([
    searchParams,
    getSalesOptions(),
    viewer.superAdmin ? getAccessRows() : null,
  ]);
  const tab = SETTINGS_TABS.includes(params.tab as SettingsTab)
    ? (params.tab as SettingsTab)
    : "reminders";

  return (
    <SettingsScreen
      options={options}
      access={rows}
      tab={tab === "access" && !rows ? "reminders" : tab}
      now={new Date().getTime()}
    />
  );
}
