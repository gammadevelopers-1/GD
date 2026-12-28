import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { PageAlerts } from "@/components/admin/page-alerts";
import { ContractBody } from "@/components/contracts/contract-body";
import {
  ApprovalRecord,
  ContractColumns,
  ContractFiles,
  ContractHeading,
  ContractHistory,
  NoteBox,
  ReasonBox,
  VersionList,
} from "@/components/contracts/contract-parts";
import { ContractAnswer } from "@/components/portal/work/contract-answer";
import { DocView } from "@/components/portal/doc-view";
import { Button } from "@/components/ui/button";
import { openClientProject } from "@/data/client-portal";
import { getContract, getRevisionText } from "@/data/contracts";
import { clientPage } from "@/lib/clients/pages";
import { signingReady } from "@/lib/contracts/boldsign";
import {
  contractTime,
  revisionLabel,
  type Revision,
} from "@/lib/contracts/contract";
import { compareDocs } from "@/lib/contracts/diff";

type Props = {
  params: Promise<{ projectId: string; contractId: string }>;
  searchParams: Promise<{ v?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const contract = await getContract((await params).contractId);
  return { title: contract?.title ?? "Contract" };
}

export default async function ClientContractPage({
  params,
  searchParams,
}: Props) {
  const [{ projectId, contractId }, { v }] = await Promise.all([
    params,
    searchParams,
  ]);
  const { viewer, zone } = await openClientProject(projectId);
  const contract = await getContract(contractId);
  if (!contract?.revisions.length) redirect(clientPage(projectId, "/contract"));
  if (contract.projectId !== projectId) notFound();

  const href = clientPage(projectId, `/contract/${contract.id}`);
  const newest = contract.revisions.at(-1)!;
  const shown = contract.revisions.find((item) => item.id === v) ?? newest;
  const text = await getRevisionText(shown.id);
  if (!text) notFound();
  const diff = text.before ? compareDocs(text.before.doc, text.doc) : null;

  return (
    <div className="mx-auto max-w-6xl">
      <PageAlerts path={href} news={newest.status + newest.signState} />
      <ContractHeading title={contract.title} revision={shown} side="client">
        <ContractFiles revision={shown} />
      </ContractHeading>
      <ContractColumns
        side={
          <>
            <ApprovalRecord revision={shown} zone={zone} />
            <VersionList
              contract={contract}
              shown={shown.id}
              href={href}
              zone={zone}
            />
            <ContractHistory contract={contract} zone={zone} />
          </>
        }
      >
        {shown === newest ? (
          <Where revision={shown} zone={zone} />
        ) : (
          <NoteBox
            title={`You are reading ${revisionLabel(shown)}`}
            tone="muted"
            action={
              <Button asChild variant="outline" className="h-10 md:h-8">
                <Link href={href}>Open {revisionLabel(newest)}</Link>
              </Button>
            }
          >
            There is a newer one, {revisionLabel(newest)}.
          </NoteBox>
        )}
        <ReasonBox revision={shown} contract={contract} />
        <ContractBody
          key={shown.id}
          diff={diff}
          since={text.before ? revisionLabel(text.before) : ""}
        >
          <DocView doc={text.doc} />
        </ContractBody>
        {shown === newest && shown.status === "sent" ? (
          <ContractAnswer
            key={`answer-${shown.id}`}
            revisionId={shown.id}
            label={revisionLabel(shown)}
            name={viewer.fullName}
            email={viewer.email}
            signs={signingReady()}
          />
        ) : null}
      </ContractColumns>
    </div>
  );
}

function Where({ revision, zone }: { revision: Revision; zone: string }) {
  const label = revisionLabel(revision);
  if (revision.status === "changes")
    return (
      <NoteBox title="You asked for changes" tone="info">
        {`${revision.answerNote}\n\nThe team is working on it. You get an alert when the next one is ready.`}
      </NoteBox>
    );
  if (revision.status !== "approved") return null;
  if (revision.signState === "signed")
    return (
      <NoteBox title={`${label} is signed`} tone="ok">
        {revision.signChangedAt
          ? `Signed ${contractTime(revision.signChangedAt, zone)}. Open the signed copy with the button at the top.`
          : "Open the signed copy with the button at the top."}
      </NoteBox>
    );
  if (revision.signState === "sent")
    return (
      <NoteBox title="Please sign it" tone="warning">
        BoldSign sent an email to {revision.answeredEmail}. Open it and sign the
        same contract you approved here.
      </NoteBox>
    );
  return (
    <NoteBox title={`You approved ${label}`} tone="ok">
      {revision.answeredBy} approved it
      {revision.answeredAt ? ` ${contractTime(revision.answeredAt, zone)}` : ""}
      .
    </NoteBox>
  );
}
