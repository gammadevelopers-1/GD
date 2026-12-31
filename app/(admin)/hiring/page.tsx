import type { Metadata } from "next";

import { HiringScreen } from "@/components/admin/hiring/hiring-screen";
import { requireTab } from "@/data/auth";
import { getCampaigns, publicOrigin } from "@/data/hiring";
import { canChange } from "@/lib/team/tabs";

export const metadata: Metadata = { title: "Hiring" };

export default async function HiringPage() {
  const viewer = await requireTab("hiring");
  const [campaigns, origin] = await Promise.all([
    getCampaigns(),
    publicOrigin(),
  ]);
  return (
    <HiringScreen
      campaigns={campaigns}
      origin={origin}
      canEdit={canChange(viewer, "hiring")}
    />
  );
}
