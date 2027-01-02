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
  previewHours,
  tellCancelled,
  type Booking,
  type HoursPreview,
} from "@/lib/hiring/booking";
import { clearCalendarLogin } from "@/lib/hiring/calendar";
import {
  clockText,
  dayName,
  parseHours,
  parseInvite,
  type HoursInput,
  type InviteInput,
  type WeekHours,
} from "@/lib/hiring/fields";
import { emailCandidate } from "@/lib/hiring/mail";
import { refreshCampaign } from "@/lib/hiring/refresh";
import { isUuid } from "@/lib/projects/validation";
import { configuredOrigin } from "@/lib/site/origin";
import { adminConfigured, adminRpc } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Interview scheduling from the dashboard and the portal. Anyone signed in
// may call these; the database says who may invite on which campaign.

const ZONE = "Asia/Karachi";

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

type Person = {
  person_id: string;
  kind: "team" | "outside";
  full_name: string;
  calendar_email: string | null;
};

export async function inviteToInterview(
  input: InviteInput,
): Promise<
  HiringResult<{ message: string; link: string | null; emailed: boolean }>
> {
  const me = await signedIn();
  if (!me) return fail("Sign in again.");
  if (!isUuid(input.campaignId)) return fail("This campaign is gone.");
  if (!adminConfigured()) return fail("The server is missing its keys.");
  const timezone = isTimezone(input.timezone) ? input.timezone : ZONE;
  const today = dayKey(new Date(), timezone);
  const parsed = parseInvite({ ...input, timezone }, today);
  if (!parsed.ok) return fail(parsed.error);
  const invite = parsed.value;
  if (!(await mayInvite(me.supabase, invite.campaignId)))
    return fail("Only an Interviewer on this campaign can invite people.");

  // Only applicants this person can see, on this campaign.
  const [{ data: people }, { data: open }, { data: campaign }, { data: rows }] =
    await Promise.all([
      me.supabase.rpc("app_hiring_interviewers", {
        campaign: invite.campaignId,
      }),
      me.supabase
        .from("app_hiring_hours")
        .select("minutes, hours")
        .eq("campaign_id", invite.campaignId)
        .eq("person_id", invite.interviewerId)
        .maybeSingle(),
      me.supabase
        .from("app_hiring_campaigns")
        .select("invite_subject, invite_body")
        .eq("id", invite.campaignId)
        .maybeSingle(),
      me.supabase
        .from("app_hiring_applications")
        .select("id")
        .eq("campaign_id", invite.campaignId)
        .in("id", invite.applicationIds.filter(isUuid)),
    ]);
  const interviewer = ((people ?? []) as Person[]).find(
    (person) => person.person_id === invite.interviewerId,
  );
  if (!interviewer) return fail("Pick an interviewer from the list.");
  if (!interviewer.calendar_email)
    return fail(
      `${interviewer.full_name} has not connected a Google Calendar yet, so there are no free times to offer.`,
    );
  const week = (open?.hours ?? {}) as WeekHours;
  const windows = Object.values(week).flat();
  if (!open || !windows.length)
    return fail(
      `${interviewer.full_name} has not set interview hours on this campaign yet.`,
    );
  const ids = (rows ?? []).map((row) => String(row.id));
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
        duration_minutes: open.minutes,
        timezone: invite.timezone,
        from_date: today,
        to_date: invite.toDate,
        weekdays: Object.keys(week).map(Number),
        day_from: windows.map(([from]) => from).sort()[0],
        day_to: windows
          .map(([, to]) => to)
          .sort()
          .at(-1),
        uses_hours: true,
        created_by: me.person,
      },
    });
    if (!made.ok || !made.data) {
      unsent.push(applicationId);
      continue;
    }
    const booking = await bookingById(String(made.data));
    if (!booking) continue;
    await dropOldInvites(me.supabase, booking, me.person);
    lastLink = origin ? interviewUrl(origin, token) : null;
    const mail = inviteEmail(booking, origin, {
      subject: String(campaign?.invite_subject ?? ""),
      body: String(campaign?.invite_body ?? ""),
    });
    const result = await emailCandidate({
      to: booking.candidateEmail,
      fromName: booking.senderName,
      subject: mail.subject,
      body: mail.body,
    });
    if (result.sent) sent += 1;
    else unsent.push(booking.candidateName);
  }
  refreshCampaign(invite.campaignId);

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
          ? `${sent} of ${total} invites were emailed. Copy the link of the others from the Interviews tab and send it yourself.`
          : total === 1
            ? "The invite is made, but the email did not go. Copy the link and send it yourself."
            : "The invites are made, but the emails did not go. Copy each person's link from the Interviews tab and send it yourself.",
      link: total === 1 ? lastLink : null,
      emailed: false,
    },
  };
}

// A new invite takes the place of an unanswered one with the same
// interviewer, so nobody can book twice.
async function dropOldInvites(
  supabase: Awaited<ReturnType<typeof createClient>>,
  booking: Booking,
  actor: string,
) {
  const { data } = await supabase
    .from("app_hiring_bookings")
    .select("id")
    .eq("application_id", booking.applicationId)
    .eq("interviewer_id", booking.interviewerId)
    .eq("status", "invited")
    .neq("id", booking.id);
  for (const row of data ?? [])
    await adminRpc(
      "app_hiring_booking_cancel",
      { booking: row.id, by_whom: "team" },
      actor,
    );
}

const NO_TIMES = {
  "no-calendar": "Connect your Google Calendar first.",
  calendar:
    "Your Google Calendar did not answer. Connect it again if this keeps happening.",
};

// The times candidates would get from these hours, before they are saved.
export async function hoursPreview(
  campaignId: string,
  input: HoursInput,
): Promise<HiringResult<HoursPreview>> {
  const me = await signedIn();
  if (!me || !isUuid(campaignId) || !(await mayInvite(me.supabase, campaignId)))
    return fail("Only an Interviewer on this campaign has hours here.");
  const parsed = parseHours(input ?? {});
  if (!parsed.ok) return parsed;
  const result = await previewHours(me.person, parsed.value, ZONE, 7);
  return result.ok
    ? { ok: true, data: result.preview }
    : fail(NO_TIMES[result.reason]);
}

// The signed-in interviewer's own hours on a campaign.
export async function saveHours(
  campaignId: string,
  input: HoursInput,
): Promise<HiringResult> {
  const me = await signedIn();
  if (!me) return fail("Sign in again.");
  if (!isUuid(campaignId)) return fail("This campaign is gone.");
  const parsed = parseHours(input ?? {});
  if (!parsed.ok) return parsed;
  const { data, error } = await me.supabase.rpc("app_hiring_hours_save", {
    campaign: campaignId,
    slot_minutes: parsed.value.minutes,
    week: parsed.value.hours,
  });
  if (error)
    return fail(
      error.message.includes("hiring_denied")
        ? "Only an Interviewer on this campaign has hours here."
        : "The hours could not be saved. Try again.",
    );
  const saved = data as
    | { ok: true }
    | { ok: false; title: string; day: string; from: string; to: string };
  if (!saved.ok)
    return fail(
      `${dayName(saved.day)} ${clockText(saved.from)} to ${clockText(saved.to)} is already yours on ${saved.title}. Pick other times here, or change them there.`,
    );
  refreshCampaign(campaignId);
  return { ok: true, data: null };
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
  if (!booking)
    return fail("Only an Interviewer on this campaign can cancel it.");
  if (booking.status === "cancelled") return { ok: true, data: null };
  const me = await signedIn();
  await cancelBooking(booking, "team", me?.person ?? null);
  after(() => tellCancelled(booking, "team"));
  refreshCampaign(booking.campaignId);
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
