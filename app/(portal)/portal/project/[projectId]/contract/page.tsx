import type { Metadata } from "next";
import { FileSignature } from "lucide-react";

import { EmptyState } from "@/components/admin/empty-state";
import { PageHeading } from "@/components/admin/page-heading";
import { ContractList } from "@/components/contracts/contract-list";
import { getClientContracts, openClientProject } from "@/data/client-portal";
import { clientPage } from "@/lib/clients/pages";

export const metadata: Metadata = { title: "Contract" };

type Props = { params: Promise<{ projectId: string }> };

export default async function ClientContractsPage({ params }: Props) {
  const { projectId } = await params;
  const { zone } = await openClientProject(projectId);
  const contracts = await getClientContracts(projectId);
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeading title="Contract" />
      {contracts.length ? (
        <ContractList
          contracts={contracts}
          side="client"
          zone={zone}
          href={clientPage(projectId, "/contract")}
        />
      ) : (
        <EmptyState
          icon={FileSignature}
          title="No contract yet"
          description="When the team sends you a contract, you read, change and approve it here."
        />
      )}
    </div>
  );
}
