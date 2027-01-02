import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CampaignScreen } from "@/components/admin/hiring/campaign-screen";
import { PortalHiringFrame } from "@/components/portal/hiring-frame";
import { getCampaign, getScheduling, publicOrigin } from "@/data/hiring";
import { requirePortalAccess } from "@/data/portal";
import { isUuid } from "@/lib/projects/validation";

export const metadata: Metadata = { title: "Applicants" };

// Someone outside the team, given this campaign. The row rules return it only
// to them; anyone else gets not found.
export default async function PortalHiringPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const viewer = await requirePortalAccess();
  const [found, origin, scheduling] = await Promise.all([
    getCampaign(id, { personId: viewer.id, manages: false }),
    publicOrigin(),
    getScheduling(id),
  ]);
  if (!found) notFound();

  return (
    <PortalHiringFrame viewer={viewer} back="/portal" label="Back">
      <CampaignScreen
        campaign={found.campaign}
        applications={found.applications}
        origin={origin}
        canEdit={false}
        base="/portal/hiring"
        backTo="/portal"
        scheduling={scheduling}
        now={new Date().getTime()}
      />
    </PortalHiringFrame>
  );
}
