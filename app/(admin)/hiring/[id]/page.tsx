import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccessPanel } from "@/components/admin/hiring/access-panel";
import { CampaignScreen } from "@/components/admin/hiring/campaign-screen";
import { PageBack } from "@/components/admin/page-back";
import { requireTab } from "@/data/auth";
import {
  getCampaign,
  getCampaignAccess,
  getCampaigns,
  getHiringPeople,
  getScheduling,
  publicOrigin,
} from "@/data/hiring";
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
  const manages = canChange(viewer, "hiring");
  const scope = { personId: viewer.id, manages };
  const [found, origin, access, people, campaigns, scheduling] =
    await Promise.all([
    getCampaign(id, scope),
    publicOrigin(),
    manages ? getCampaignAccess(id) : [],
    manages ? getHiringPeople() : [],
    manages ? getCampaigns(scope) : [],
    getScheduling(id),
  ]);
  if (!found) notFound();

  return (
    <>
      <PageBack href="/hiring" label="Hiring" />
      <CampaignScreen
        campaign={found.campaign}
        applications={found.applications}
        origin={origin}
        canEdit={manages}
        scheduling={scheduling}
        here={`/hiring/${id}`}
        access={
          manages ? (
            <AccessPanel
              campaignId={id}
              access={access}
              people={people.filter((person) => person.id !== viewer.id)}
              campaigns={campaigns}
            />
          ) : null
        }
      />
    </>
  );
}
