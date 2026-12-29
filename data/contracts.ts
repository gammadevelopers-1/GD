import "server-only";

import { cache } from "react";

import type {
  ApprovalDevice,
  Contract,
  ContractEvent,
  ContractRow,
  Revision,
} from "@/lib/contracts/contract";
import { isUuid } from "@/lib/projects/validation";
import { readLongDoc, type Doc } from "@/lib/sales/brief";
import { createClient } from "@/lib/supabase/server";

type Row = Record<string, unknown>;

const words = (value: unknown) => (value ? String(value) : null);

export async function getContracts(projectId: string): Promise<ContractRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_contracts_of", {
    home: projectId,
  });
  if (error) throw new Error("The contracts could not be loaded.");
  return (data as Row[]).map((row) => ({
    id: String(row.id),
    title: String(row.title),
    version: Number(row.version),
    round: Number(row.round),
    status: row.status as ContractRow["status"],
    signState: row.sign_state as ContractRow["signState"],
    movedAt: String(row.moved_at),
    sentBy: words(row.sent_by_name),
  }));
}

const toRevision = (row: Row): Revision => ({
  id: String(row.id),
  version: Number(row.version),
  round: Number(row.round),
  status: row.status as Revision["status"],
  cameFrom: row.came_from as Revision["cameFrom"],
  reason: String(row.reason ?? ""),
  createdBy: String(row.created_by_name ?? ""),
  createdAt: String(row.created_at),
  savedAt: String(row.saved_at),
  sentBy: words(row.sent_by_name),
  sentAt: words(row.sent_at),
  answeredBy: words(row.answered_by_name),
  answeredEmail: words(row.answered_by_email),
  answeredAt: words(row.answered_at),
  answerNote: String(row.answer_note ?? ""),
  device: (row.answer_device as ApprovalDevice | null) ?? null,
  docHash: words(row.doc_hash),
  signState: row.sign_state as Revision["signState"],
  signChangedAt: words(row.sign_changed_at),
  hasSignedFile: Boolean(row.has_signed_file),
  hasEvidence: Boolean(row.has_evidence),
});

export const getContract = cache(
  async (id: string): Promise<Contract | null> => {
    if (!isUuid(id)) return null;
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("app_contract", { target: id });
    if (error) throw new Error("The contract could not be loaded.");
    if (!data) return null;
    const row = data as Row;
    return {
      id: String(row.id),
      title: String(row.title),
      projectId: String(row.project),
      projectName: String(row.project_name),
      team: Boolean(row.team),
      revisions: ((row.revisions as Row[] | null) ?? []).map(toRevision),
      events: (row.events as Row[]).map((event) => ({
        id: Number(event.id),
        revisionId: words(event.revision),
        kind: event.kind as ContractEvent["kind"],
        side: event.side as ContractEvent["side"],
        actor: String(event.actor_name ?? ""),
        note: String(event.note ?? ""),
        at: String(event.at),
      })),
    };
  },
);

export type RevisionText = {
  title: string;
  projectName: string;
  version: number;
  round: number;
  doc: Doc;
  approval: { name: string; email: string; at: string; hash: string } | null;
  // The one the client saw before this one.
  before: { id: string; version: number; round: number; doc: Doc } | null;
};

export async function getRevisionText(
  revisionId: string,
): Promise<RevisionText | null> {
  if (!isUuid(revisionId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_contract_text", {
    revision: revisionId,
  });
  if (error) throw new Error("The contract could not be loaded.");
  if (!data) return null;
  const row = data as Row;
  const before = row.before as Row | null;
  return {
    title: String(row.title),
    projectName: String(row.project_name),
    version: Number(row.version),
    round: Number(row.round),
    doc: readLongDoc(row.doc),
    approval: row.approval as RevisionText["approval"],
    before: before
      ? {
          id: String(before.id),
          version: Number(before.version),
          round: Number(before.round),
          doc: readLongDoc(before.doc),
        }
      : null,
  };
}

export async function getSignedFiles(revisionId: string) {
  if (!isUuid(revisionId)) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("app_contract_files", {
    revision: revisionId,
  });
  return data as { signed: string | null; evidence: string | null } | null;
}
