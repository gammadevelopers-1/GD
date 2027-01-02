import "server-only";

import { randomUUID } from "node:crypto";

import { openSecret, sealSecret } from "@/lib/credentials/crypto";
import {
  GoogleError,
  googleConfigured,
  revokeSignIn,
} from "@/lib/google/calendar";
import {
  fromOf,
  openGmail,
  rawEmail,
  readMessage,
  recipientsOf,
  type Gmail,
  type ReadMail,
} from "@/lib/google/gmail";
import { adminRpc } from "@/lib/supabase/admin";

// The careers mailbox (202701010004): every email with an applicant is
// copied into the dashboard, and the dashboard sends through it.

const SEAL = "hiring-mailbox";
export const MAILBOX_FROM_NAME = "Gamma Developers Hiring";

type Stored = {
  email: string;
  ciphertext: string;
  nonce: string;
  authTag: string;
  keyVersion: number;
  historyId: string | null;
  lastSyncedAt: string | null;
};

async function stored() {
  const result = await adminRpc("app_hiring_mailbox_secret", {});
  return result.ok ? (result.data as Stored | null) : null;
}

export async function saveMailbox(input: {
  refreshToken: string;
  email: string;
  connectedBy: string;
}) {
  return adminRpc("app_hiring_mailbox_save", {
    payload: {
      ...sealSecret(input.refreshToken, SEAL),
      email: input.email,
      connectedBy: input.connectedBy,
    },
  });
}

export async function clearMailbox(actor: string | null = null) {
  const box = await stored();
  if (box) {
    try {
      await revokeSignIn(openSecret(box, SEAL));
    } catch {}
  }
  await adminRpc("app_hiring_mailbox_clear", {}, actor);
}

type Open = {
  gmail: Gmail;
  email: string;
  historyId: string | null;
  lastSyncedAt: string | null;
};

export async function openMailbox(): Promise<Open | null> {
  if (!googleConfigured()) return null;
  const box = await stored();
  if (!box) return null;
  try {
    return {
      gmail: openGmail(openSecret(box, SEAL)),
      email: box.email.toLowerCase(),
      historyId: box.historyId,
      lastSyncedAt: box.lastSyncedAt,
    };
  } catch (error) {
    console.error("[hiring] mailbox key", error);
    return null;
  }
}

function problemOf(error: unknown) {
  if (error instanceof GoogleError) {
    // Google says when the Gmail API is switched off for the project.
    if (/has not been used|is disabled/i.test(error.message))
      return "The Gmail API is switched off in Google Cloud. Turn it on for this project, then the mailbox starts working.";
    if (error.signedOut)
      return "Google signed the mailbox out. Connect it again.";
    return error.message;
  }
  console.error("[hiring] mailbox", error);
  return error instanceof Error ? error.message : "The mailbox did not answer.";
}

type Row = {
  gmail_id: string;
  thread_id: string;
  candidate_email: string;
  direction: "in" | "out";
  from_name: string;
  from_email: string;
  to_emails: string[];
  cc_emails: string[];
  subject: string;
  body: string;
  snippet: string;
  message_id: string;
  refs: string;
  attachments: ReadMail["attachments"];
  sent_at: string;
  sent_by: string | null;
  sent_by_name: string;
  alert: boolean;
};

function rowOf(
  mail: ReadMail,
  candidate: string,
  extra: { sentBy?: { id: string; name: string } | null; alert?: boolean } = {},
): Row {
  return {
    gmail_id: mail.id,
    thread_id: mail.threadId,
    candidate_email: candidate,
    direction: mail.sent ? "out" : "in",
    from_name: mail.from.name,
    from_email: mail.from.email,
    to_emails: mail.to,
    cc_emails: mail.cc,
    subject: mail.subject,
    body: mail.text,
    snippet: mail.snippet,
    message_id: mail.messageId,
    refs: mail.references,
    attachments: mail.attachments,
    sent_at: mail.sentAt,
    sent_by: extra.sentBy?.id ?? null,
    sent_by_name: extra.sentBy?.name ?? "",
    alert: Boolean(extra.alert),
  };
}

async function store(rows: Row[]) {
  let added = 0;
  for (let at = 0; at < rows.length; at += 50) {
    const result = await adminRpc("app_hiring_mail_store", {
      rows: rows.slice(at, at + 50),
    });
    if (result.ok) added += Number(result.data ?? 0);
  }
  return added;
}

// A few at a time, so Gmail is not flooded.
async function inTurn<T, R>(
  items: T[],
  work: (item: T) => Promise<R>,
  width = 8,
) {
  const out: R[] = [];
  for (let at = 0; at < items.length; at += width)
    out.push(...(await Promise.all(items.slice(at, at + width).map(work))));
  return out;
}

const SEARCH = "-in:spam -in:trash";

// The same inbox written another way: Gmail ignores dots, and a "+tag" is
// only a label. Their reply can come from the plain address.
function inboxOf(address: string) {
  const [name, host] = address.toLowerCase().split("@");
  const plain = name.split("+")[0];
  return /^(gmail|googlemail)\.com$/.test(host ?? "")
    ? `${plain.replaceAll(".", "")}@gmail.com`
    : `${plain}@${host}`;
}

function matcher(emails: string[]) {
  const exact = new Set(emails);
  const inboxes = new Map(emails.map((email) => [inboxOf(email), email]));
  return (address: string) =>
    exact.has(address) ? address : inboxes.get(inboxOf(address));
}

export type SyncResult =
  | { ok: true; added: number }
  | { ok: false; reason: "not-connected" | "failed"; problem?: string };

// Brings in new mail: the last 60 days the first time, then only what
// arrived since the last check.
export async function syncMailbox(): Promise<SyncResult> {
  const box = await openMailbox();
  if (!box) return { ok: false, reason: "not-connected" };
  const { gmail } = box;
  try {
    const targets = await adminRpc("app_hiring_mail_targets", {});
    const known = targets.ok
      ? (targets.data as { emails: string[]; threads: Record<string, string> })
      : { emails: [], threads: {} };
    const applicantOf = matcher(known.emails);
    const threads = new Map(Object.entries(known.threads));

    let found: { id: string; threadId: string }[] = [];
    let history: string | null = null;
    const backfill = async (days: number) => {
      history = (await gmail.profile()).historyId;
      let page: string | undefined;
      for (let turn = 0; turn < 5; turn += 1) {
        const listed = await gmail.list(`newer_than:${days}d ${SEARCH}`, page);
        found.push(...(listed.messages ?? []));
        page = listed.nextPageToken;
        if (!page) break;
      }
    };

    if (!box.historyId) await backfill(60);
    else {
      try {
        let page: string | undefined;
        for (let turn = 0; turn < 10; turn += 1) {
          const changes = await gmail.history(box.historyId, page);
          for (const step of changes.history ?? [])
            for (const added of step.messagesAdded ?? [])
              found.push(added.message);
          history = changes.historyId ?? history;
          page = changes.nextPageToken;
          if (!page) break;
        }
      } catch (error) {
        // Too long since the last check: Google forgot that point.
        if (error instanceof GoogleError && error.status === 404) {
          found = [];
          await backfill(7);
        } else throw error;
      }
    }

    const seen = new Set<string>();
    found = found.filter((item) => !seen.has(item.id) && seen.add(item.id));

    // Which of these belong with an applicant.
    const matched = (
      await inTurn(found, async (item) => {
        const thread = threads.get(item.threadId);
        if (thread) return { ...item, candidate: thread };
        const head = await gmail.headers(item.id);
        const from = fromOf(head).email;
        const candidate = (
          from === box.email
            ? recipientsOf(head)
            : [from, ...recipientsOf(head)]
        )
          .filter((address) => address !== box.email)
          .map(applicantOf)
          .find(Boolean);
        return candidate ? { ...item, candidate } : null;
      })
    ).filter((item) => item !== null);

    const firstTime = !box.lastSyncedAt;
    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const rows = await inTurn(matched, async (item) => {
      const mail = readMessage(await gmail.message(item.id), box.email);
      return rowOf(mail, item.candidate, {
        alert:
          !firstTime && !mail.sent && new Date(mail.sentAt).getTime() > dayAgo,
      });
    });
    const added = await store(rows);
    await adminRpc("app_hiring_mailbox_state", { history, problem: null });
    return { ok: true, added };
  } catch (error) {
    const problem = problemOf(error);
    await adminRpc("app_hiring_mailbox_state", { history: null, problem });
    return { ok: false, reason: "failed", problem };
  }
}

// Every email with one person, found by their address. Catches what the
// minute check could not know about: emails from before they were added as an
// applicant, and replies Gmail put in spam.
export async function collectWith(candidate: string, known: Set<string>) {
  const box = await openMailbox();
  if (!box) return 0;
  const words = [...new Set([candidate, inboxOf(candidate)])].flatMap((who) =>
    ["from", "to", "cc"].map((field) => `${field}:"${who}"`),
  );
  try {
    const listed = await box.gmail.list(
      `{${words.join(" ")}} newer_than:180d in:anywhere -in:trash`,
    );
    const missing = (listed.messages ?? []).filter(({ id }) => !known.has(id));
    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const rows = await inTurn(missing, async ({ id }) => {
      const mail = readMessage(await box.gmail.message(id), box.email);
      return rowOf(mail, candidate, {
        alert: !mail.sent && new Date(mail.sentAt).getTime() > dayAgo,
      });
    });
    return await store(rows);
  } catch (error) {
    console.error("[hiring] collect", problemOf(error));
    return 0;
  }
}

export type SendResult = {
  sent: boolean;
  through: "mailbox" | "none";
  problem?: string;
};

// Sends one email to a candidate through the careers mailbox and keeps it
// on their page. A reply goes into the latest thread with them.
export async function sendThroughMailbox(input: {
  to: string;
  subject: string;
  body: string;
  html?: string;
  reply?: boolean;
  fromName?: string;
  sentBy?: { id: string; name: string } | null;
}): Promise<SendResult> {
  const box = await openMailbox();
  if (!box) return { sent: false, through: "none" };
  const to = input.to.toLowerCase();
  let subject = input.subject;
  type Thread = {
    threadId: string;
    subject: string;
    messageId: string;
    refs: string;
  };
  let thread: Thread | null = null;
  if (input.reply) {
    const last = await adminRpc("app_hiring_mail_last", { address: to });
    thread = last.ok ? (last.data as Thread | null) : null;
    if (thread?.subject)
      subject = /^re:/i.test(thread.subject)
        ? thread.subject
        : `Re: ${thread.subject}`;
  }
  try {
    const sent = await box.gmail.send(
      rawEmail({
        fromName: input.fromName?.trim() || MAILBOX_FROM_NAME,
        from: box.email,
        to,
        subject,
        body: input.body,
        html: input.html,
        inReplyTo: thread?.messageId || null,
        references: thread?.refs || null,
      }),
      thread && !thread.threadId.startsWith(KEPT_HERE) ? thread.threadId : null,
    );
    const mail = readMessage(await box.gmail.message(sent.id), box.email);
    await store([
      rowOf({ ...mail, sent: true }, to, { sentBy: input.sentBy ?? null }),
    ]);
    return { sent: true, through: "mailbox" };
  } catch (error) {
    return { sent: false, through: "mailbox", problem: problemOf(error) };
  }
}

// Emails sent before the mailbox was connected have no Gmail thread.
const KEPT_HERE = "local:";

// An email that went out another way (no mailbox connected): still kept on
// the candidate's page.
export async function keepSentElsewhere(input: {
  to: string;
  subject: string;
  body: string;
  fromEmail: string;
  fromName?: string;
  sentBy?: { id: string; name: string } | null;
}) {
  const id = `${KEPT_HERE}${randomUUID()}`;
  await store([
    {
      gmail_id: id,
      thread_id: id,
      candidate_email: input.to.toLowerCase(),
      direction: "out",
      from_name: input.fromName?.trim() || MAILBOX_FROM_NAME,
      from_email: input.fromEmail,
      to_emails: [input.to.toLowerCase()],
      cc_emails: [],
      subject: input.subject,
      body: input.body,
      snippet: input.body.slice(0, 200),
      message_id: "",
      refs: "",
      attachments: [],
      sent_at: new Date().toISOString(),
      sent_by: input.sentBy?.id ?? null,
      sent_by_name: input.sentBy?.name ?? "",
      alert: false,
    },
  ]);
}

export async function mailAttachment(gmailId: string, attachmentId: string) {
  const box = await openMailbox();
  if (!box || gmailId.startsWith(KEPT_HERE)) return null;
  try {
    const part = await box.gmail.attachment(gmailId, attachmentId);
    return part.data
      ? Buffer.from(part.data.replace(/-/g, "+").replace(/_/g, "/"), "base64")
      : null;
  } catch {
    return null;
  }
}
