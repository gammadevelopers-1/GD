import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FileSignature } from "lucide-react";

import { EmptyState } from "@/components/admin/empty-state";
import { ContractList } from "@/components/contracts/contract-list";
import { NewContract } from "@/components/contracts/new-contract";
import { AddSignedContract } from "@/components/contracts/signed-files";
import { PageBack } from "@/components/admin/page-back";
import { requireTab } from "@/data/auth";
import { getContracts } from "@/data/contracts";
import { getProjectSide } from "@/data/project-clients";
import { getWorkProject } from "@/data/work";
import { TEAM_ZONE } from "@/lib/clients/meeting";
import { isUuid } from "@/lib/projects/validation";

export const metadata: Metadata = { title: "Contracts" };

type Props = { params: Promise<{ id: string }> };

export default async function ContractsPage({ params }: Props) {
  await requireTab("projects");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [project, side, contracts] = await Promise.all([
    getWorkProject(id),
    getProjectSide(id),
    getContracts(id),
  ]);
  if (!project || !side.runs) notFound();
  const href = `/tasks/projects/${id}/contracts`;

  return (
    <div className="mx-auto max-w-6xl">
      <PageBack href={`/tasks/projects/${project.id}`} label={project.name} />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-foreground text-2xl leading-8 font-semibold tracking-[-0.035em]">
          Contracts
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <AddSignedContract projectId={id} />
          <NewContract projectId={id} />
        </div>
      </div>
      {contracts.length ? (
        <ContractList
          contracts={contracts}
          side="team"
          zone={TEAM_ZONE}
          href={href}
        />
      ) : (
        <EmptyState
          icon={FileSignature}
          title="No contract yet"
          description="Write one here, send it to the client, and every change after that is kept."
        />
      )}
    </div>
  );
}
