import "server-only";

import {
  BoldSignError,
  documentNews,
  sendToSign,
  signedFile,
  signingReady,
  takeBack,
  type SignNews,
} from "@/lib/contracts/boldsign";
import type { SignState } from "@/lib/contracts/contract";
import { contractPdf } from "@/lib/contracts/pdf";
import { pushNews } from "@/lib/notifications/push";
import { readLongDoc } from "@/lib/sales/brief";
import { adminRpc, putStorageFile } from "@/lib/supabase/admin";

export const CONTRACT_BUCKET = "app-contract-files";

type Letter = {
  id: string;
  contract: string;
  title: string;
  project_name: string;
  label: string;
  doc: unknown;
  name: string;
  email: string;
  approved_at: string;
  doc_hash: string;
  sign_state: SignState;
  document_id: string | null;
};

async function rpc<T>(fn: string, args: Record<string, unknown>) {
  const result = await adminRpc(fn, args);
  if (!result.ok) throw new Error(`${fn}: ${result.message}`);
  return result.data as T;
}

const save = (
  revision: string,
  state: SignState,
  more: { document?: string; detail?: string | null; file?: string } = {},
) =>
  rpc<Letter | null>("app_contract_signing", {
    revision,
    state,
    document_id: more.document ?? null,
    detail: more.detail ?? null,
    file: more.file ?? null,
  });

const problemOf = (error: unknown) => {
  if (error instanceof BoldSignError) return error.message;
  console.error("[contracts]", error);
  return "Something went wrong while sending it.";
};

export const fileName = (title: string, label: string) =>
  `${`${title} ${label}`.replace(/[^\p{L}\p{N} ._-]+/gu, "").trim() || "Contract"}.pdf`;

// Emails the approved contract to the client to sign. Safe to call twice.
export async function askToSign(revision: string): Promise<string | null> {
  if (!signingReady()) return "BoldSign is not connected.";
  const letter = await rpc<Letter | null>("app_contract_sign_claim", {
    revision,
  });
  if (!letter) return "It is already on its way.";

  let problem: string | null = null;
  try {
    const pdf = await contractPdf({
      title: letter.title,
      label: letter.label,
      project: letter.project_name,
      doc: readLongDoc(letter.doc),
      approval: {
        name: letter.name,
        email: letter.email,
        at: letter.approved_at,
        hash: letter.doc_hash,
      },
      toSign: true,
    });
    const document = await sendToSign({
      title: `${letter.title}, ${letter.label}`,
      message: `This is the same contract you approved for ${letter.project_name}. Please sign it.`,
      name: letter.name,
      email: letter.email,
      reference: letter.id,
      fileName: fileName(letter.title, letter.label),
      pdf,
    });
    await save(revision, "sent", { document });
  } catch (error) {
    problem = problemOf(error);
    await save(revision, "failed", { detail: problem });
  }
  if (!problem) await dropOlder(revision, letter.label);
  await pushNews();
  return problem;
}

// An older version that still waits for a signature is taken back.
async function dropOlder(revision: string, label: string) {
  const older = await rpc<Letter[]>("app_contract_outdated", { revision });
  for (const item of older) {
    const detail = `Replaced by ${label}`;
    try {
      if (item.document_id) await takeBack(item.document_id, detail);
      await save(item.id, "cancelled", { detail });
    } catch (error) {
      console.error("[contracts] take back", problemOf(error));
    }
  }
}

async function settle(letter: Letter, news: SignNews) {
  if (letter.sign_state !== "sent" || !letter.document_id) return;
  if (news.state !== "signed") {
    await save(letter.id, news.state, { detail: news.detail });
    return;
  }
  const bytes = await signedFile(letter.document_id);
  const file = `${letter.contract}/${letter.id}.pdf`;
  if (!(await putStorageFile(CONTRACT_BUCKET, file, bytes, "application/pdf")))
    throw new Error("The signed file was not saved.");
  await save(letter.id, "signed", { file });
}

// News from BoldSign about one document. Other documents of the account are left alone.
export async function takeNews(document: string, news: SignNews) {
  const letter = await rpc<Letter | null>("app_contract_by_document", {
    document_id: document,
  });
  if (!letter) return;
  await settle(letter, news);
  await pushNews();
}

// Asks about contracts that wait for a signature, for news that never arrived.
export async function checkWaiting() {
  if (!signingReady()) return 0;
  const waiting = await rpc<Letter[]>("app_contract_unsigned", {});
  for (const letter of waiting)
    try {
      const news = await documentNews(letter.document_id as string);
      if (news) await settle(letter, news);
    } catch (error) {
      console.error("[contracts] check", problemOf(error));
    }
  return waiting.length;
}
