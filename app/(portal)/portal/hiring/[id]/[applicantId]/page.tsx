import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CandidateScreen } from "@/components/admin/hiring/candidate-screen";
import { PortalHiringFrame } from "@/components/portal/hiring-frame";
import { getCandidate, getScheduling } from "@/data/hiring";
import { requirePortalAccess } from "@/data/portal";
import { isUuid } from "@/lib/projects/validation";

export const metadata: Metadata = { title: "Candidate" };

export default async function PortalCandidatePage({
  params,
}: {
  params: Promise<{ id: string; applicantId: string }>;
}) {
  const { id, applicantId } = await params;
  if (!isUuid(id) || !isUuid(applicantId)) notFound();
  const viewer = await requirePortalAccess();
  const [found, scheduling] = await Promise.all([
    getCandidate(id, applicantId, { personId: viewer.id, manages: false }),
    getScheduling(id),
  ]);
  if (!found) notFound();

  return (
    <PortalHiringFrame
      viewer={viewer}
      back={`/portal/hiring/${id}`}
      label={found.campaign.title}
    >
      <CandidateScreen
        {...found}
        canEdit={false}
        scheduling={scheduling}
        base={`/portal/hiring/${id}`}
      />
    </PortalHiringFrame>
  );
}
