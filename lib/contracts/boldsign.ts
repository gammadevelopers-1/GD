import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { DATE_SIZE, DATE_TAG, SIGN_SIZE, SIGN_TAG } from "@/lib/contracts/pdf";
import type { SignState } from "@/lib/contracts/contract";

const API =
  process.env.BOLDSIGN_API_URL?.trim().replace(/\/$/, "") ||
  "https://api.boldsign.com";

const EXPIRES_DAYS = 60;
// BoldSign tries again for a while when the site did not answer.
const OLD_NEWS_MS = 3 * 24 * 60 * 60 * 1000;

const apiKey = () => process.env.BOLDSIGN_API_KEY?.trim() || null;

export const signingReady = () => apiKey() !== null;

export class BoldSignError extends Error {}

async function ask(method: string, path: string, body?: unknown) {
  const key = apiKey();
  if (!key) throw new BoldSignError("BoldSign is not connected.");
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      "X-API-KEY": key,
      ...(body === undefined ? null : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  }).catch(() => {
    throw new BoldSignError("BoldSign did not answer.");
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    console.error("[boldsign]", method, path, response.status, text);
    throw new BoldSignError(
      response.status === 401
        ? "BoldSign refused the API key."
        : response.status === 402
          ? "The BoldSign plan has no documents left."
          : response.status === 429
            ? "BoldSign is busy. Try again in an hour."
            : `BoldSign refused it (${response.status}). ${text.slice(0, 200)}`.trim(),
    );
  }
  return response;
}

export async function sendToSign(input: {
  title: string;
  message: string;
  name: string;
  email: string;
  reference: string;
  fileName: string;
  pdf: Buffer;
}): Promise<string> {
  const response = await ask("POST", "/v1/document/send", {
    Title: input.title,
    Message: input.message,
    Signers: [
      {
        Name: input.name,
        EmailAddress: input.email,
        SignerType: "Signer",
        SignerOrder: 1,
      },
    ],
    Files: [
      {
        base64: `data:application/pdf;base64,${input.pdf.toString("base64")}`,
        fileName: input.fileName,
      },
    ],
    UseTextTags: true,
    TextTagDefinitions: [
      {
        DefinitionId: SIGN_TAG,
        Type: "Signature",
        SignerIndex: 1,
        IsRequired: true,
        Size: { Width: SIGN_SIZE.width, Height: SIGN_SIZE.height },
      },
      {
        DefinitionId: DATE_TAG,
        Type: "DateSigned",
        SignerIndex: 1,
        IsRequired: true,
        DateFormat: "dd MMM, yyyy",
        Size: { Width: DATE_SIZE.width, Height: DATE_SIZE.height },
      },
    ],
    ExpiryDays: EXPIRES_DAYS,
    ReminderSettings: {
      EnableAutoReminder: true,
      ReminderDays: 3,
      ReminderCount: 5,
    },
    MetaData: { revision: input.reference },
  });
  const data = (await response.json().catch(() => null)) as {
    documentId?: string;
  } | null;
  if (!data?.documentId)
    throw new BoldSignError("BoldSign gave no document number.");
  return data.documentId;
}

export type SignNews = { state: SignState; detail: string | null };

const STATES: Record<string, SignState> = {
  completed: "signed",
  declined: "declined",
  expired: "expired",
  revoked: "cancelled",
  sendfailed: "failed",
  deliveryfailed: "failed",
};

type DocumentData = {
  documentId?: string;
  status?: string;
  signerDetails?: { declineMessage?: string | null }[];
};

// null while nothing is decided yet, like when the client only opened it.
export function readNews(
  word: string | undefined,
  data: DocumentData | undefined,
): SignNews | null {
  const state = STATES[String(word ?? "").toLowerCase()];
  if (!state) return null;
  const said = data?.signerDetails?.find(
    (item) => item.declineMessage,
  )?.declineMessage;
  return {
    state,
    detail:
      state === "failed"
        ? "BoldSign could not send it. Check the client's email address."
        : state === "declined"
          ? (said ?? null)
          : null,
  };
}

export async function documentNews(id: string): Promise<SignNews | null> {
  const response = await ask(
    "GET",
    `/v1/document/properties?documentId=${encodeURIComponent(id)}`,
  );
  const data = (await response.json()) as DocumentData;
  return readNews(data.status, data);
}

export async function signedFile(id: string) {
  const response = await ask(
    "GET",
    `/v1/document/download?documentId=${encodeURIComponent(id)}`,
  );
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (Buffer.from(bytes.subarray(0, 5)).toString("latin1") !== "%PDF-")
    throw new BoldSignError("BoldSign did not give the signed file.");
  return bytes;
}

export async function takeBack(id: string, message: string) {
  await ask(
    "POST",
    `/v1/document/revoke?documentId=${encodeURIComponent(id)}`,
    { Message: message },
  );
}

export type WebhookEvent = {
  event?: { eventType?: string };
  data?: DocumentData;
};

// The header reads "t=<seconds>, s0=<sign>, s1=<sign>". There are two while the secret changes.
export function webhookIsReal(raw: string, header: string | null) {
  const secret = process.env.BOLDSIGN_WEBHOOK_SECRET?.trim();
  if (!secret || !header) return false;
  const parts = header.split(",").map((part) => {
    const at = part.indexOf("=");
    return [part.slice(0, at).trim(), part.slice(at + 1).trim()] as const;
  });
  const time = parts.find(([name]) => name === "t")?.[1] ?? "";
  if (
    !/^\d+$/.test(time) ||
    Math.abs(Date.now() - Number(time) * 1000) > OLD_NEWS_MS
  )
    return false;
  const mine = createHmac("sha256", secret).update(`${time}.${raw}`).digest();
  return parts.some(([name, value]) => {
    if (!/^s\d$/.test(name)) return false;
    const theirs = Buffer.from(value, "hex");
    return theirs.length === mine.length && timingSafeEqual(theirs, mine);
  });
}
