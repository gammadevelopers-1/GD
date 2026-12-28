import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { OnboardingScreen } from "@/components/admin/work/onboarding-screen";
import { PageBack } from "@/components/admin/page-back";
import { requireTab } from "@/data/auth";
import { getOnboarding } from "@/data/onboarding";
import { getWorkProject } from "@/data/work";
import { isUuid } from "@/lib/projects/validation";

export const metadata: Metadata = { title: "Onboarding" };

type Props = { params: Promise<{ id: string }> };

export default async function OnboardingPage({ params }: Props) {
  const viewer = await requireTab("projects");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [project, onboarding] = await Promise.all([
    getWorkProject(id),
    getOnboarding(id),
  ]);
  if (!project) notFound();

  return (
    <div className="mx-auto max-w-6xl">
      <PageBack href={`/tasks/projects/${project.id}`} label={project.name} />
      <OnboardingScreen projectId={id} me={viewer.id} saved={onboarding} />
    </div>
  );
}
