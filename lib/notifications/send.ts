import "server-only";

const BASE_URL =
  process.env.RESEND_BASE_URL?.trim().replace(/\/$/, "") ||
  "https://api.resend.com";
const ENDPOINT = `${BASE_URL}/emails`;

export type EmailAttachment = {
  filename: string;
  content: string;
  contentType: string;
};

type EmailInput = {
  to: string | string[];
  subject: string;
  body: string;
  /** Set so hitting Reply answers the person, not this mailbox. */
  replyTo?: string;
  html?: string;
  fromName?: string;
  attachments?: EmailAttachment[];
};

function senderNamed(from: string, name: string | undefined) {
  if (!name) return from;
  const address = /<([^>]+)>/.exec(from)?.[1] ?? from;
  return `${name.replace(/["<>\r\n]/g, "")} <${address}>`;
}

export type EmailResult =
  | { sent: true }
  | { sent: false; reason: "not-configured" | "failed"; detail?: string };

export function notificationsConfigured() {
  return Boolean(
    process.env.RESEND_API_KEY?.trim() &&
    process.env.NOTIFICATIONS_FROM?.trim(),
  );
}

export async function sendEmail({
  to,
  subject,
  body,
  replyTo,
  html,
  fromName,
  attachments,
}: EmailInput): Promise<EmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.NOTIFICATIONS_FROM?.trim();
  const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);

  if (!apiKey || !from) return { sent: false, reason: "not-configured" };
  if (!recipients.length)
    return { sent: false, reason: "failed", detail: "no recipients" };

  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: senderNamed(from, fromName),
        to: recipients,
        subject,
        text: body,
        ...(html ? { html } : null),
        ...(replyTo ? { reply_to: replyTo } : null),
        ...(attachments?.length
          ? {
              attachments: attachments.map((file) => ({
                filename: file.filename,
                content: Buffer.from(file.content, "utf8").toString("base64"),
                content_type: file.contentType,
              })),
            }
          : null),
      }),
    });

    if (!response.ok) {
      return {
        sent: false,
        reason: "failed",
        detail:
          `status ${response.status} ${(await response.text()).slice(0, 300)}`.trim(),
      };
    }
    return { sent: true };
  } catch (error) {
    return {
      sent: false,
      reason: "failed",
      detail: error instanceof Error ? error.message : "unknown",
    };
  }
}

export async function sendEmailQuietly(
  input: EmailInput,
): Promise<EmailResult> {
  try {
    return await sendEmail(input);
  } catch {
    return { sent: false, reason: "failed" };
  }
}
