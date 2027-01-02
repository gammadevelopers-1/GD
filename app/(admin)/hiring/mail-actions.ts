"use server";

import { revalidatePath } from "next/cache";

import { getViewer } from "@/data/auth";
import { getClientViewer } from "@/data/portal";
import type { HiringResult } from "@/data/hiring";
import { emailCandidate } from "@/lib/hiring/mail";
import {
  clearMailbox,
  collectWith,
  openMailbox,
  syncMailbox,
} from "@/lib/hiring/mailbox";
import { refreshCampaign } from "@/lib/hiring/refresh";
import { pushNews } from "@/lib/notifications/push";
import { isUuid } from "@/lib/projects/validation";
import { createClient } from "@/lib/supabase/server";
import { canChange } from "@/lib/team/tabs";

// Candidate emails in the dashboard (see 202701010004).

const fail = (message: string) => ({ ok: false as const, message });

export type MailItem = {
  id: string;
  direction: "in" | "out";
  fromName: string;
  fromEmail: string;
  subject: string;
  body: string;
  sentAt: string;
  sentByName: string;
  attachments: { id: string; name: string; size: number; type: string }[];
};

async function applicantOf(applicationId: string) {
  if (!isUuid(applicationId)) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_hiring_applications")
    .select("id, email, full_name, campaign_id")
    .eq("id", applicationId)
    .maybeSingle();
  return data ? { supabase, applicant: data } : null;
}

// The emails with one applicant, oldest first.
export async function candidateMail(
  applicationId: string,
): Promise<HiringResult<{ items: MailItem[]; mayWrite: boolean }>> {
  const found = await applicantOf(applicationId);
  if (!found) return fail("This applicant is gone.");
  const { supabase, applicant } = found;
  const email = String(applicant.email).toLowerCase();
  const [{ data }, { data: may }] = await Promise.all([
    supabase
      .from("app_hiring_mail")
      .select(
        "id, direction, from_name, from_email, subject, body, sent_at, sent_by_name, attachments",
      )
      .eq("candidate_email", email)
      .order("sent_at")
      .limit(200),
    supabase.rpc("app_hiring_may_email", { address: email }),
  ]);
  return {
    ok: true,
    data: {
      mayWrite: may === true,
      items: (data ?? []).map((row) => ({
        id: row.id,
        direction: row.direction,
        fromName: row.from_name,
        fromEmail: row.from_email,
        subject: row.subject,
        body: row.body,
        sentAt: row.sent_at,
        sentByName: row.sent_by_name,
        attachments: Array.isArray(row.attachments) ? row.attachments : [],
      })),
    },
  };
}

export async function emailApplicant(input: {
  applicationId: string;
  subject: string;
  body: string;
}): Promise<HiringResult> {
  const found = await applicantOf(input.applicationId);
  if (!found) return fail("This applicant is gone.");
  const { supabase, applicant } = found;
  const body = String(input.body ?? "").trim();
  if (!body) return fail("Write the email first.");
  if (body.length > 20_000)
    return fail("Keep the email under 20,000 characters.");
  const { data: may } = await supabase.rpc("app_hiring_may_email", {
    address: applicant.email,
  });
  if (may !== true)
    return fail("Only an Interviewer on this campaign can write to them.");

  const me = (await getViewer()) ?? (await getClientViewer());
  const name = me?.fullName ?? "";
  const subject =
    String(input.subject ?? "")
      .trim()
      .slice(0, 300) || "About your application to Gamma Developers";
  const result = await emailCandidate({
    to: applicant.email,
    subject,
    body,
    reply: true,
    fromName: name,
    sentBy: me ? { id: me.id, name } : null,
  });
  if (!result.sent) return fail("The email did not go. Try again in a minute.");
  refreshCampaign(String(applicant.campaign_id));
  return { ok: true, data: null };
}

// Opening a candidate looks through the whole mailbox for them once.
export async function collectMail(
  applicationId: string,
): Promise<HiringResult<number>> {
  const found = await applicantOf(applicationId);
  if (!found) return fail("This applicant is gone.");
  await checkMailNow();
  const email = String(found.applicant.email).toLowerCase();
  const { data } = await found.supabase
    .from("app_hiring_mail")
    .select("gmail_id")
    .eq("candidate_email", email)
    .limit(1000);
  const added = await collectWith(
    email,
    new Set((data ?? []).map((row) => String(row.gmail_id))),
  );
  if (added) await pushNews().catch(() => null);
  return { ok: true, data: added };
}

// "Check for new mail": the minute-by-minute check, right now.
export async function checkMailNow(): Promise<HiringResult<number>> {
  const supabase = await createClient();
  const { data: status } = await supabase.rpc("app_hiring_mailbox_status");
  if (!status) return fail("The careers mailbox is not connected.");
  const box = await openMailbox();
  if (
    box?.lastSyncedAt &&
    Date.now() - new Date(box.lastSyncedAt).getTime() < 15_000
  )
    return { ok: true, data: 0 };
  const result = await syncMailbox();
  if (!result.ok) return fail(result.problem ?? "The mailbox did not answer.");
  return { ok: true, data: result.added };
}

export async function disconnectMailbox(): Promise<HiringResult> {
  const viewer = await getViewer();
  if (!viewer || !canChange(viewer, "hiring"))
    return fail("Only whoever runs Hiring can disconnect the mailbox.");
  await clearMailbox(viewer.id);
  revalidatePath("/hiring", "layout");
  return { ok: true, data: null };
}
