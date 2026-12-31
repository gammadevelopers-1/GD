import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CampaignScreen } from "@/components/admin/hiring/campaign-screen";
import { PageBack } from "@/components/admin/page-back";
import { requireTab } from "@/data/auth";
import { getCampaign, publicOrigin } from "@/data/hiring";
import { isUuid } from "@/lib/projects/validation";
import { canChange } from "@/lib/team/tabs";

export const metadata: Metadata = { title: "Hiring" };

export default async function HiringCampaignPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const viewer = await requireTab("hiring");
  const [found, origin] = await Promise.all([getCampaign(id), publicOrigin()]);
  if (!found) notFound();

  return (
    <>
      <PageBack href="/hiring" label="Hiring" />
      <CampaignScreen
        campaign={found.campaign}
        applications={found.applications}
        origin={origin}
        canEdit={canChange(viewer, "hiring")}
      />
    </>
  );
}
