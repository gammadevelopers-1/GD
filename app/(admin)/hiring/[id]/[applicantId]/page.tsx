import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CandidateScreen } from "@/components/admin/hiring/candidate-screen";
import { PageBack } from "@/components/admin/page-back";
import { requireTab } from "@/data/auth";
import { getCandidate, getScheduling } from "@/data/hiring";
import { isUuid } from "@/lib/projects/validation";
import { canChange } from "@/lib/team/tabs";

export const metadata: Metadata = { title: "Candidate" };

export default async function CandidatePage({
  params,
}: {
  params: Promise<{ id: string; applicantId: string }>;
}) {
  const { id, applicantId } = await params;
  if (!isUuid(id) || !isUuid(applicantId)) notFound();
  const viewer = await requireTab("hiring");
  const manages = canChange(viewer, "hiring");
  const [found, scheduling] = await Promise.all([
    getCandidate(id, applicantId, { personId: viewer.id, manages }),
    getScheduling(id),
  ]);
  if (!found) notFound();

  return (
    <>
      <PageBack href={`/hiring/${id}`} label={found.campaign.title} />
      <CandidateScreen
        {...found}
        canEdit={manages}
        scheduling={scheduling}
        base={`/hiring/${id}`}
      />
    </>
  );
}
