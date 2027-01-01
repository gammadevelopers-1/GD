import "server-only";

import { sendEmailQuietly, type EmailResult } from "@/lib/notifications/send";

// The hiring mailbox (a real Google Workspace mailbox). Candidates reply
// here, so a reply to any hiring email lands with the team.
export const CAREERS_EMAIL = "careers@gammadevelopers.com";
const FROM_NAME = "Gamma Developers Hiring";

// An email to a candidate.
export async function emailCandidate(input: {
  to: string;
  subject: string;
  body: string;
}) {
  return sendEmailQuietly({
    to: [input.to],
    subject: input.subject,
    body: input.body,
    replyTo: CAREERS_EMAIL,
    fromName: FROM_NAME,
  });
}

// An email to someone on the hiring side (an interviewer).
export async function emailInterviewer(input: {
  to: string;
  subject: string;
  body: string;
}): Promise<EmailResult> {
  if (!input.to) return { sent: false, reason: "failed", detail: "no address" };
  return sendEmailQuietly({
    to: [input.to],
    subject: input.subject,
    body: input.body,
    fromName: FROM_NAME,
  });
}
