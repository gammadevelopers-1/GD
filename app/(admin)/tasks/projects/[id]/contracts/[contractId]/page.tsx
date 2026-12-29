import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { WriteOnly } from "@/components/admin/can-change";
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
import { ContractDraft } from "@/components/contracts/contract-draft";
import { RenameContract } from "@/components/contracts/new-contract";
import { PageBack } from "@/components/admin/page-back";
import { SignedFiles } from "@/components/contracts/signed-files";
import { StartRevision } from "@/components/contracts/team-buttons";
import { DocView } from "@/components/portal/doc-view";
import { Button } from "@/components/ui/button";
import { requireTab } from "@/data/auth";
import { getContract, getRevisionText } from "@/data/contracts";
import { getProjectSide } from "@/data/project-clients";
import { TEAM_ZONE } from "@/lib/clients/meeting";
import {
  contractTime,
  onlyFiles,
  revisionLabel,
  type Contract,
  type Revision,
} from "@/lib/contracts/contract";
import { compareDocs } from "@/lib/contracts/diff";

type Props = {
  params: Promise<{ id: string; contractId: string }>;
  searchParams: Promise<{ v?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const contract = await getContract((await params).contractId);
  return { title: contract?.title ?? "Contract" };
}

export default async function ContractPage({ params, searchParams }: Props) {
  await requireTab("projects");
  const [{ id, contractId }, { v }] = await Promise.all([params, searchParams]);
  const contract = await getContract(contractId);
  if (!contract?.team || contract.projectId !== id) notFound();
  if (!contract.revisions.length) notFound();

  const href = `/tasks/projects/${id}/contracts/${contract.id}`;
  const newest = contract.revisions.at(-1)!;
  const shown = contract.revisions.find((item) => item.id === v) ?? newest;
  const [text, side] = await Promise.all([
    getRevisionText(shown.id),
    getProjectSide(id),
  ]);
  if (!text) notFound();
  const since = text.before ? revisionLabel(text.before) : "";

  return (
    <div className="mx-auto max-w-6xl">
      <PageAlerts path={href} news={newest.status + newest.signState} />
      <PageBack
        href={`/tasks/projects/${id}/contracts`}
        label={`${contract.projectName} contracts`}
      />
      <ContractHeading title={contract.title} revision={shown} side="team">
        <RenameContract id={contract.id} title={contract.title} />
        <ContractFiles revision={shown} />
      </ContractHeading>
      <ContractColumns
        side={
          <>
            <ApprovalRecord revision={shown} zone={TEAM_ZONE} />
            <VersionList
              contract={contract}
              shown={shown.id}
              href={href}
              zone={TEAM_ZONE}
            />
            <ContractHistory contract={contract} zone={TEAM_ZONE} />
          </>
        }
      >
        {shown.status === "draft" ? (
          <ContractDraft
            key={shown.id}
            contractId={contract.id}
            revision={shown}
            doc={text.doc}
            before={text.before?.doc ?? null}
            since={since}
            clients={side.clients.map((client) => client.name)}
            listHref={`/tasks/projects/${id}/contracts`}
          />
        ) : (
          <>
            {shown === newest ? (
              <Where contract={contract} revision={shown} />
            ) : (
              <NoteBox
                title={`You are reading ${revisionLabel(shown)}`}
                tone="muted"
                action={
                  <div className="flex flex-wrap gap-2">
                    <Button asChild variant="outline" className="h-10 md:h-8">
                      <Link href={href}>Open {revisionLabel(newest)}</Link>
                    </Button>
                    {shown.status === "approved" ? (
                      <SignedFiles projectId={id} revision={shown} />
                    ) : null}
                  </div>
                }
              >
                {shown.answerNote
                  ? `The client asked: ${shown.answerNote}`
                  : `There is a newer one, ${revisionLabel(newest)}.`}
              </NoteBox>
            )}
            <ReasonBox revision={shown} contract={contract} />
            {onlyFiles(shown) ? null : (
              <ContractBody
                key={shown.id}
                diff={
                  text.before ? compareDocs(text.before.doc, text.doc) : null
                }
                since={since}
              >
                <DocView doc={text.doc} />
              </ContractBody>
            )}
          </>
        )}
      </ContractColumns>
    </div>
  );
}

// Where the newest one stands and what to do next.
function Where({
  contract,
  revision,
}: {
  contract: Contract;
  revision: Revision;
}) {
  const label = revisionLabel(revision);
  const next =
    revision.status === "approved"
      ? `V${revision.version + 1}`
      : `V${revision.version} R${revision.round + 1}`;
  const revise = (main: boolean) => (
    <WriteOnly>
      <StartRevision contractId={contract.id} label={next} main={main} />
    </WriteOnly>
  );

  if (revision.status === "sent") {
    const opened = contract.events.find(
      (event) => event.kind === "opened" && event.revisionId === revision.id,
    );
    return (
      <NoteBox
        title="Waiting for the client's answer"
        tone="info"
        action={
          <div className="flex flex-wrap gap-2">
            {revise(false)}
            <SignedFiles projectId={contract.projectId} revision={revision} />
          </div>
        }
      >
        {opened
          ? `${opened.actor} opened it ${contractTime(opened.at, TEAM_ZONE)}.`
          : "The client has not opened it yet."}
      </NoteBox>
    );
  }
  if (revision.status === "changes")
    return (
      <NoteBox
        title={`${revision.answeredBy ?? "The client"} wants changes in ${label}`}
        tone="warning"
        action={revise(true)}
      >
        {revision.answerNote}
      </NoteBox>
    );

  const signed = revision.signState === "signed";
  return (
    <NoteBox
      title={
        signed
          ? `${label} is signed`
          : `${revision.answeredBy ?? "The client"} approved ${label}`
      }
      tone="ok"
      action={
        <div className="flex flex-wrap gap-2">
          {revise(false)}
          <SignedFiles
            projectId={contract.projectId}
            revision={revision}
            main={!signed}
          />
        </div>
      }
    >
      {!signed
        ? "Get it signed outside, then upload the signed copy here."
        : revision.hasEvidence
          ? "The signed copy and its evidence are at the top of this page."
          : "The signed copy is at the top of this page. The evidence is not here yet."}
    </NoteBox>
  );
}
