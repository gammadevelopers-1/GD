"use server";

import { randomBytes } from "node:crypto";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import type { HiringResult } from "@/data/hiring";
import { dayKey, isTimezone } from "@/lib/booking/schedule";
import {
  bookingById,
  cancelBooking,
  interviewUrl,
  inviteEmail,
  tellCancelled,
} from "@/lib/hiring/booking";
import { clearCalendarLogin } from "@/lib/hiring/calendar";
import { parseInvite, type InviteInput } from "@/lib/hiring/fields";
import { emailCandidate } from "@/lib/hiring/mail";
import { isUuid } from "@/lib/projects/validation";
import { configuredOrigin } from "@/lib/site/origin";
import { adminConfigured, adminRpc } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Interview scheduling from the dashboard and the portal. Anyone signed in
// may call these; the database says who may invite on which campaign.

const fail = (message: string) => ({ ok: false as const, message });

async function signedIn() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const person = data?.claims?.sub;
  return person ? { supabase, person: String(person) } : null;
}

async function mayInvite(
  supabase: Awaited<ReturnType<typeof createClient>>,
  campaignId: string,
) {
  const { data } = await supabase.rpc("app_hiring_may_invite", {
    campaign: campaignId,
  });
  return data === true;
}

function refresh(campaignId: string) {
  revalidatePath(`/hiring/${campaignId}`);
  revalidatePath(`/portal/hiring/${campaignId}`);
}

export async function inviteToInterview(
  input: InviteInput,
): Promise<
  HiringResult<{ message: string; link: string | null; emailed: boolean }>
> {
  const me = await signedIn();
  if (!me) return fail("Sign in again.");
  if (!isUuid(input.campaignId)) return fail("This campaign is gone.");
  if (!adminConfigured()) return fail("The server is missing its keys.");
  const timezone = isTimezone(input.timezone) ? input.timezone : "Asia/Karachi";
  const parsed = parseInvite(
    { ...input, timezone },
    dayKey(new Date(), timezone),
  );
  if (!parsed.ok) return fail(parsed.error);
  const invite = parsed.value;
  if (!(await mayInvite(me.supabase, invite.campaignId)))
    return fail("Only an Interviewer on this campaign can invite people.");

  const { data: people } = await me.supabase.rpc("app_hiring_interviewers", {
    campaign: invite.campaignId,
  });
  const interviewer = (
    (people ?? []) as {
      person_id: string;
      kind: "team" | "outside";
      full_name: string;
      calendar_email: string | null;
    }[]
  ).find((person) => person.person_id === invite.interviewerId);
  if (!interviewer) return fail("Pick an interviewer from the list.");
  if (!interviewer.calendar_email)
    return fail(
      `${interviewer.full_name} has not connected a Google Calendar yet, so there are no free times to offer.`,
    );

  // Only applicants this person can see, on this campaign.
  const { data: applicants } = await me.supabase
    .from("app_hiring_applications")
    .select("id")
    .eq("campaign_id", invite.campaignId)
    .in("id", invite.applicationIds.filter(isUuid));
  const ids = (applicants ?? []).map((row) => String(row.id));
  if (!ids.length) return fail("Those applicants are gone.");

  const origin = configuredOrigin() ?? "";
  let sent = 0;
  const unsent: string[] = [];
  let lastLink: string | null = null;
  for (const applicationId of ids) {
    const token = randomBytes(24).toString("base64url");
    const made = await adminRpc("app_hiring_booking_create", {
      payload: {
        application_id: applicationId,
        campaign_id: invite.campaignId,
        interviewer_id: interviewer.person_id,
        interviewer_kind: interviewer.kind,
        interviewer_name: interviewer.full_name,
        token,
        duration_minutes: invite.durationMinutes,
        timezone: invite.timezone,
        from_date: invite.fromDate,
        to_date: invite.toDate,
        weekdays: invite.weekdays,
        day_from: invite.dayFrom,
        day_to: invite.dayTo,
        message: invite.message,
        created_by: me.person,
      },
    });
    if (!made.ok || !made.data) {
      unsent.push(applicationId);
      continue;
    }
    const booking = await bookingById(String(made.data));
    if (!booking) continue;
    lastLink = origin ? interviewUrl(origin, token) : null;
    const mail = inviteEmail(booking, origin);
    const result = await emailCandidate({
      to: booking.candidateEmail,
      subject: mail.subject,
      body: mail.body,
    });
    if (result.sent) sent += 1;
    else unsent.push(booking.candidateName);
  }
  refresh(invite.campaignId);

  const total = ids.length;
  if (!unsent.length)
    return {
      ok: true,
      data: {
        message:
          total === 1
            ? "Invite sent. They pick a time from the link in the email."
            : `${total} invites sent. Each person picks a time from their link.`,
        link: null,
        emailed: true,
      },
    };
  return {
    ok: true,
    data: {
      message:
        sent > 0
          ? `${sent} of ${total} invites were emailed. Copy the link of the others from their page and send it yourself.`
          : total === 1
            ? "The invite is made, but the email did not go. Copy the link and send it yourself."
            : "The invites are made, but the emails did not go. Copy each person's link from their page and send it yourself.",
      link: total === 1 ? lastLink : null,
      emailed: false,
    },
  };
}

// The booking, if this person may manage it.
async function manageable(bookingId: string) {
  const me = await signedIn();
  if (!me || !isUuid(bookingId)) return null;
  const { data } = await me.supabase
    .from("app_hiring_bookings")
    .select("id, campaign_id")
    .eq("id", bookingId)
    .maybeSingle();
  if (!data || !(await mayInvite(me.supabase, String(data.campaign_id))))
    return null;
  return bookingById(bookingId);
}

export async function cancelInterview(
  bookingId: string,
): Promise<HiringResult> {
  const booking = await manageable(bookingId);
  if (!booking) return fail("Only an Interviewer on this campaign can cancel it.");
  if (booking.status === "cancelled") return { ok: true, data: null };
  const me = await signedIn();
  await cancelBooking(booking, "team", me?.person ?? null);
  after(() => tellCancelled(booking, "team"));
  refresh(booking.campaignId);
  return { ok: true, data: null };
}

export async function interviewLink(
  bookingId: string,
): Promise<HiringResult<string>> {
  const booking = await manageable(bookingId);
  const origin = configuredOrigin();
  if (!booking || !origin) return fail("The link could not be made.");
  return { ok: true, data: interviewUrl(origin, booking.token) };
}

export async function disconnectCalendar(): Promise<HiringResult> {
  const me = await signedIn();
  if (!me) return fail("Sign in again.");
  await clearCalendarLogin(me.person, me.person);
  revalidatePath("/hiring", "layout");
  revalidatePath("/portal", "layout");
  return { ok: true, data: null };
}
