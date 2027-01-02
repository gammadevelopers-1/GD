import "server-only";

import { keepSentElsewhere, sendThroughMailbox } from "@/lib/hiring/mailbox";
import { sendEmailQuietly, type EmailResult } from "@/lib/notifications/send";

// The hiring mailbox (a real Google Workspace mailbox). Candidates reply
// here, so a reply to any hiring email lands with the team.
export const CAREERS_EMAIL = "careers@gammadevelopers.com";
const FROM_NAME = "Gamma Developers Hiring";

// An email to a candidate: through the careers mailbox when it is connected
// (so it sits in the Gmail thread too), otherwise from the site's sender
// with replies going to the mailbox. Either way it shows on their page.
export async function emailCandidate(input: {
  to: string;
  subject: string;
  body: string;
  html?: string;
  reply?: boolean;
  // Whose name it comes from. The address stays the careers mailbox.
  fromName?: string;
  sentBy?: { id: string; name: string } | null;
}): Promise<EmailResult> {
  const mailbox = await sendThroughMailbox(input);
  if (mailbox.sent) return { sent: true };
  if (mailbox.through === "mailbox")
    console.error("[hiring] mailbox send", mailbox.problem);

  const result = await sendEmailQuietly({
    to: [input.to],
    subject: input.subject,
    body: input.body,
    html: input.html,
    replyTo: CAREERS_EMAIL,
    fromName: input.fromName?.trim() || FROM_NAME,
  });
  if (result.sent)
    await keepSentElsewhere({ ...input, fromEmail: CAREERS_EMAIL }).catch(
      () => null,
    );
  return result;
}

// An email to someone on the hiring side (an interviewer).
export async function emailInterviewer(input: {
  to: string;
  subject: string;
  body: string;
  html: string;
}): Promise<EmailResult> {
  if (!input.to) return { sent: false, reason: "failed", detail: "no address" };
  return sendEmailQuietly({
    to: [input.to],
    subject: input.subject,
    body: input.body,
    html: input.html,
    fromName: FROM_NAME,
  });
}
