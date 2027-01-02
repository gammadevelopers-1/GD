import "server-only";

import { randomUUID } from "node:crypto";

import {
  GOOGLE_API_BASE,
  GoogleError,
  forgetAccessToken,
  googleAccessToken,
} from "@/lib/google/calendar";

// The Gmail parts the careers mailbox needs: read new mail, read one
// message, send, and fetch an attachment.

export const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
];

const GMAIL = GOOGLE_API_BASE
  ? `${GOOGLE_API_BASE}/gmail/v1/users/me`
  : "https://gmail.googleapis.com/gmail/v1/users/me";

type Header = { name: string; value: string };
type Part = {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: Header[];
  body?: { size?: number; data?: string; attachmentId?: string };
  parts?: Part[];
};
export type GmailMessage = {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  historyId?: string;
  payload?: Part;
};

export type MailAttachment = {
  id: string;
  name: string;
  size: number;
  type: string;
};

export type ReadMail = {
  id: string;
  threadId: string;
  sent: boolean;
  from: { name: string; email: string };
  to: string[];
  cc: string[];
  subject: string;
  messageId: string;
  references: string;
  sentAt: string;
  snippet: string;
  text: string;
  attachments: MailAttachment[];
};

export function openGmail(refreshToken: string) {
  async function call<T>(method: string, path: string, body?: unknown) {
    const token = await googleAccessToken(refreshToken);
    const response = await fetch(`${GMAIL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    }).catch(() => {
      throw new GoogleError("Gmail did not answer.");
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 401) forgetAccessToken(refreshToken);
      throw new GoogleError(
        data?.error?.message ?? `Gmail error ${response.status}`,
        response.status,
        response.status === 401,
      );
    }
    return data as T;
  }

  return {
    profile: () =>
      call<{ emailAddress: string; historyId: string }>("GET", "/profile"),
    list: (query: string, pageToken?: string) =>
      call<{
        messages?: { id: string; threadId: string }[];
        nextPageToken?: string;
      }>(
        "GET",
        `/messages?${new URLSearchParams({
          q: query,
          maxResults: "100",
          ...(pageToken ? { pageToken } : null),
        })}`,
      ),
    history: (startHistoryId: string, pageToken?: string) =>
      call<{
        history?: {
          messagesAdded?: { message: { id: string; threadId: string } }[];
        }[];
        historyId?: string;
        nextPageToken?: string;
      }>(
        "GET",
        `/history?${new URLSearchParams({
          startHistoryId,
          historyTypes: "messageAdded",
          maxResults: "500",
          ...(pageToken ? { pageToken } : null),
        })}`,
      ),
    headers: (id: string) =>
      call<GmailMessage>(
        "GET",
        `/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc`,
      ),
    message: (id: string) =>
      call<GmailMessage>("GET", `/messages/${id}?format=full`),
    attachment: (messageId: string, attachmentId: string) =>
      call<{ data?: string; size?: number }>(
        "GET",
        `/messages/${messageId}/attachments/${attachmentId}`,
      ),
    send: (raw: string, threadId?: string | null) =>
      call<{ id: string; threadId: string }>("POST", "/messages/send", {
        raw,
        ...(threadId ? { threadId } : null),
      }),
  };
}

export type Gmail = ReturnType<typeof openGmail>;

const headerOf = (part: Part | undefined, name: string) =>
  part?.headers?.find((item) => item.name.toLowerCase() === name.toLowerCase())
    ?.value ?? "";

// "Name <a@b.c>, d@e.f" -> the addresses, lower case.
export function addressesIn(value: string): string[] {
  return [
    ...value.matchAll(/[\w.!#$%&'*+/=?^`{|}~-]+@[\w-]+(?:\.[\w-]+)+/g),
  ].map((match) => match[0].toLowerCase());
}

function nameAndAddress(value: string) {
  const email = addressesIn(value)[0] ?? "";
  const name = value
    .replace(/<[^>]*>/, "")
    .replace(/["']/g, "")
    .trim();
  return { name: name && name !== email ? name : "", email };
}

export function fromOf(message: GmailMessage) {
  return nameAndAddress(headerOf(message.payload, "From"));
}

export function recipientsOf(message: GmailMessage) {
  return [
    ...addressesIn(headerOf(message.payload, "To")),
    ...addressesIn(headerOf(message.payload, "Cc")),
  ];
}

const decode = (data: string) =>
  Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString(
    "utf8",
  );

// Where mail apps start the quoted earlier email.
const QUOTE =
  /<div[^>]+(?:class="?gmail_quote|id="?(?:appendonsend|divRplyFwdMsg))|<blockquote/i;

// For a reply that came without a plain text version.
function replyText(html: string) {
  const at = html.search(QUOTE);
  if (at < 0) return htmlToText(html);
  const quoted = htmlToText(html.slice(at));
  return `${htmlToText(html.slice(0, at))}\n\n${quoted.replace(/^/gm, "> ")}`;
}

function htmlToText(html: string) {
  return html
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&[lr]squo;/g, "'")
    .replace(/&[lr]dquo;/g, '"')
    .replace(/&#(\d{1,6});/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function walk(
  part: Part | undefined,
  found: { plain: string[]; html: string[]; files: MailAttachment[] },
) {
  if (!part) return;
  const type = (part.mimeType ?? "").toLowerCase();
  if (part.filename && part.body?.attachmentId) {
    found.files.push({
      id: part.body.attachmentId,
      name: part.filename.slice(0, 200),
      size: part.body.size ?? 0,
      type: type || "application/octet-stream",
    });
  } else if (type === "text/plain" && part.body?.data) {
    found.plain.push(decode(part.body.data));
  } else if (type === "text/html" && part.body?.data) {
    found.html.push(decode(part.body.data));
  }
  for (const child of part.parts ?? []) walk(child, found);
}

export function readMessage(message: GmailMessage, mailbox: string): ReadMail {
  const found = {
    plain: [] as string[],
    html: [] as string[],
    files: [] as MailAttachment[],
  };
  walk(message.payload, found);
  const text = (
    found.plain.join("\n").trim() || replyText(found.html.join("\n"))
  ).slice(0, 50_000);
  const from = fromOf(message);
  return {
    id: message.id,
    threadId: message.threadId,
    sent:
      Boolean(message.labelIds?.includes("SENT")) ||
      from.email === mailbox.toLowerCase(),
    from,
    to: addressesIn(headerOf(message.payload, "To")),
    cc: addressesIn(headerOf(message.payload, "Cc")),
    subject: headerOf(message.payload, "Subject").slice(0, 500),
    messageId: headerOf(message.payload, "Message-ID").slice(0, 500),
    references: headerOf(message.payload, "References").slice(0, 2000),
    sentAt: new Date(Number(message.internalDate ?? Date.now())).toISOString(),
    snippet: (message.snippet ?? "").slice(0, 300),
    text,
    attachments: found.files.slice(0, 20),
  };
}

// An email ready for messages.send: plain text, with the designed version
// next to it when there is one.
export function rawEmail(input: {
  fromName: string;
  from: string;
  to: string;
  subject: string;
  body: string;
  html?: string;
  inReplyTo?: string | null;
  references?: string | null;
}) {
  const encodeHeader = (value: string) =>
    /^[\x20-\x7e]*$/.test(value)
      ? value
      : `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
  const clean = (value: string) => value.replace(/[\r\n]+/g, " ").trim();
  const part = (type: string, text: string) => [
    `Content-Type: ${type}; charset=UTF-8`,
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(text, "utf8").toString("base64").replace(/.{76}/g, "$&\r\n"),
  ];
  const boundary = `part-${randomUUID()}`;
  const lines = [
    `From: ${encodeHeader(clean(input.fromName.replace(/["<>(),:;@[\]\\]/g, " ")))} <${clean(input.from)}>`,
    `To: ${clean(input.to)}`,
    `Subject: ${encodeHeader(clean(input.subject))}`,
    ...(input.inReplyTo ? [`In-Reply-To: ${clean(input.inReplyTo)}`] : []),
    ...(input.references || input.inReplyTo
      ? [
          `References: ${clean(`${input.references ?? ""} ${input.inReplyTo ?? ""}`)}`,
        ]
      : []),
    "MIME-Version: 1.0",
    ...(input.html
      ? [
          `Content-Type: multipart/alternative; boundary="${boundary}"`,
          "",
          `--${boundary}`,
          ...part("text/plain", input.body),
          `--${boundary}`,
          ...part("text/html", input.html),
          `--${boundary}--`,
        ]
      : part("text/plain", input.body)),
  ];
  return Buffer.from(lines.join("\r\n"), "utf8").toString("base64url");
}
