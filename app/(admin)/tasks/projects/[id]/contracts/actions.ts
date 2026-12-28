"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { mayChange, VIEW_ONLY } from "@/data/auth";
import { signingReady } from "@/lib/contracts/boldsign";
import { CONTRACT_NOTE_MAX } from "@/lib/contracts/contract";
import { tellContractSent } from "@/lib/contracts/notify";
import { askToSign } from "@/lib/contracts/signing";
import { isUuid } from "@/lib/projects/validation";
import { checkDoc } from "@/lib/sales/brief";
import { createClient } from "@/lib/supabase/server";

type Result<T = null> = { ok: true; data: T } | { ok: false; error: string };

const fail = (error: string) => ({ ok: false as const, error });

const FAILED = "That did not work. Try again.";

// The database says who may do what, its P0001 messages are meant to be read.
async function run<T>(
  fn: string,
  args: Record<string, unknown>,
  ids: unknown[],
): Promise<Result<T>> {
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!ids.every((id) => typeof id === "string" && isUuid(id)))
    return fail("That contract was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(fn, args);
  if (error)
    return fail(
      error.code === "P0001" || error.code === "42501" ? error.message : FAILED,
    );
  return { ok: true, data: data as T };
}

const refresh = () => {
  revalidatePath("/tasks/projects/[id]/contracts", "layout");
  revalidatePath("/portal/project/[projectId]", "layout");
};

export async function addContract(
  projectId: string,
  title: string,
): Promise<Result<string>> {
  const made = await run<string>(
    "app_contract_add",
    { home: projectId, new_title: String(title ?? "") },
    [projectId],
  );
  if (made.ok) refresh();
  return made;
}

export async function renameContract(
  id: string,
  title: string,
): Promise<Result> {
  const saved = await run<null>(
    "app_contract_rename",
    { target: id, new_title: String(title ?? "") },
    [id],
  );
  if (saved.ok) refresh();
  return saved;
}

export async function startRevision(
  contractId: string,
): Promise<Result<string>> {
  const made = await run<string>(
    "app_contract_revise",
    { target: contractId },
    [contractId],
  );
  if (made.ok) refresh();
  return made;
}

export async function saveDraft(
  revisionId: string,
  draft: {
    doc: string;
    cameFrom: "team" | "client";
    reason: string;
    seen: string;
  },
): Promise<Result<string>> {
  let raw: unknown;
  try {
    raw = JSON.parse(draft.doc);
  } catch {
    return fail(FAILED);
  }
  const doc = checkDoc(raw, true);
  if (typeof doc === "string") return fail(doc);
  if (Number.isNaN(Date.parse(draft.seen))) return fail(FAILED);
  const saved = await run<string | null>(
    "app_contract_write",
    {
      revision: revisionId,
      new_doc: doc,
      from_side: draft.cameFrom === "client" ? "client" : "team",
      why: String(draft.reason ?? "").slice(0, CONTRACT_NOTE_MAX),
      seen: draft.seen,
    },
    [revisionId],
  );
  if (!saved.ok) return saved;
  return saved.data
    ? { ok: true, data: saved.data }
    : fail("Someone else changed this draft. Reload the page to see it.");
}

export async function discardDraft(revisionId: string): Promise<Result> {
  const gone = await run<null>(
    "app_contract_discard",
    { revision: revisionId },
    [revisionId],
  );
  if (gone.ok) refresh();
  return gone;
}

export async function sendRevision(revisionId: string): Promise<Result> {
  const sent = await run<null>("app_contract_send", { revision: revisionId }, [
    revisionId,
  ]);
  if (!sent.ok) return sent;
  after(() => tellContractSent(revisionId));
  refresh();
  return sent;
}

// Sends an approved one to BoldSign, for the first time or again.
export async function sendForSignature(
  contractId: string,
  revisionId: string,
): Promise<Result> {
  if (!signingReady()) return fail("BoldSign is not connected yet.");
  const found = await run<{
    team: boolean;
    revisions: { id: string }[] | null;
  } | null>("app_contract", { target: contractId }, [contractId, revisionId]);
  if (!found.ok) return found;
  if (
    !found.data?.team ||
    !found.data.revisions?.some((item) => item.id === revisionId)
  )
    return fail("That contract was not found.");
  const problem = await askToSign(revisionId).catch(() => FAILED);
  refresh();
  return problem ? fail(problem) : { ok: true, data: null };
}
