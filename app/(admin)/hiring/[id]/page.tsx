import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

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
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ applicant?: string | string[] }>;
}) {
  const [{ id }, { applicant }] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  // Alerts name the applicant.
  if (typeof applicant === "string" && isUuid(applicant))
    redirect(`/hiring/${id}/${applicant}`);
  const viewer = await requireTab("hiring");
  const manages = canChange(viewer, "hiring");
  const scope = { personId: viewer.id, manages };
  const [found, origin, access, team, campaigns, scheduling] =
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
        now={new Date().getTime()}
        people={
          manages
            ? {
                access,
                team: team.filter((person) => person.id !== viewer.id),
                campaigns,
              }
            : null
        }
      />
    </>
  );
}
