import type { Metadata } from "next";

import { SettingsScreen } from "@/components/admin/sales/settings-screen";
import { getAccessRows, getSalesOptions, requireSales } from "@/data/sales";
import {
  CONNECT_MESSAGES,
  SETTINGS_TABS,
  type ConnectMessage,
  type SettingsTab,
} from "@/lib/sales/connect";

export const metadata: Metadata = { title: "Sales settings" };

export default async function SalesSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; google?: string }>;
}) {
  const { access } = await requireSales("setup");
  const [params, options, rows] = await Promise.all([
    searchParams,
    getSalesOptions(),
    access.owner ? getAccessRows() : null,
  ]);
  const tab = SETTINGS_TABS.includes(params.tab as SettingsTab)
    ? (params.tab as SettingsTab)
    : "profiles";
  const google =
    params.google && params.google in CONNECT_MESSAGES
      ? (params.google as ConnectMessage)
      : null;

  return (
    <SettingsScreen
      options={options}
      access={rows}
      tab={tab === "access" && !rows ? "profiles" : tab}
      google={google}
      now={new Date().getTime()}
    />
  );
}
