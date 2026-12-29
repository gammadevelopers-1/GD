"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { getViewer, mayChange, VIEW_ONLY } from "@/data/auth";
import {
  CONTRACT_BUCKET,
  CONTRACT_NOTE_MAX,
  SIGNED_TYPES,
} from "@/lib/contracts/contract";
import { tellContractSent } from "@/lib/contracts/notify";
import { TOO_BIG, UPLOAD_MAX } from "@/lib/files/limit";
import { pushNews } from "@/lib/notifications/push";
import { isUuid } from "@/lib/projects/validation";
import { checkDoc } from "@/lib/sales/brief";
import { removeStoragePaths } from "@/lib/supabase/admin";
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

// The browser sends the file straight to storage with the link from here.
export async function startSignedUpload(
  projectId: string,
  file: { name: string; size: number; type: string },
): Promise<Result<{ path: string; url: string }>> {
  const viewer = await getViewer();
  if (!viewer) return fail("Sign in again, then try once more.");
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(projectId)) return fail("That project was not found.");
  if (!file.size) return fail(`${file.name} is empty.`);
  if (file.size > UPLOAD_MAX) return fail(TOO_BIG);
  if (!SIGNED_TYPES.includes(file.type)) return fail("Use a PDF or a picture.");
  const safe =
    String(file.name)
      .replace(/[^\w.-]+/g, "_")
      .slice(-80) || "file";
  const path = `${projectId}/${viewer.id}/${randomUUID()}-${safe}`;
  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from(CONTRACT_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) return fail("The upload could not start. Try again.");
  return { ok: true, data: { path, url: data.signedUrl } };
}

type SignedFiles = { signed: string | null; evidence: string | null };

const pathOf = (value: unknown) =>
  typeof value === "string" && value ? value : null;

// Adds the signed copy and its evidence, or changes one of them.
export async function saveSignedFiles(
  revisionId: string,
  files: SignedFiles,
): Promise<Result> {
  const saved = await run<string[]>(
    "app_contract_sign",
    {
      revision: revisionId,
      signed: pathOf(files.signed),
      evidence: pathOf(files.evidence),
    },
    [revisionId],
  );
  if (!saved.ok) return saved;
  after(pushNews);
  if (saved.data.length)
    after(() => removeStoragePaths(CONTRACT_BUCKET, saved.data));
  refresh();
  return { ok: true, data: null };
}

// For a contract that was written and signed outside the app.
export async function addSignedContract(
  projectId: string,
  title: string,
  files: SignedFiles,
): Promise<Result<string>> {
  const made = await run<string>(
    "app_contract_add_signed",
    {
      home: projectId,
      new_title: String(title ?? ""),
      signed: pathOf(files.signed),
      evidence: pathOf(files.evidence),
    },
    [projectId],
  );
  if (!made.ok) return made;
  after(pushNews);
  refresh();
  return made;
}
