"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { mayChange, requireTab, VIEW_ONLY } from "@/data/auth";
import type { HiringResult } from "@/data/hiring";
import { ensureClientAccount } from "@/lib/clients/account";
import {
  EMAILS,
  isStatus,
  parseCampaign,
  parseEmails,
  parseGuide,
  parseInterview,
  parseOutsidePerson,
  slugFor,
  type CampaignInput,
  type EmailTexts,
  type InterviewGuide,
  type InterviewInput,
  type OutsidePerson,
} from "@/lib/hiring/fields";
import { refreshCampaign } from "@/lib/hiring/refresh";
import { CV_BUCKET } from "@/lib/hiring/server";
import { linkBaseMessage, resolveLinkBase } from "@/lib/invites/base-url";
import { finish, firstName } from "@/lib/booking/email";
import { sendEmail } from "@/lib/notifications/send";
import { isUuid } from "@/lib/projects/validation";
import {
  adminConfigured,
  generatePasswordToken,
  removeStoragePaths,
} from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { canChange } from "@/lib/team/tabs";

const fail = (message: string) => ({ ok: false as const, message });

async function mayEdit() {
  await requireTab("hiring");
  return mayChange("hiring");
}

function refresh(id?: string) {
  revalidatePath("/hiring");
  revalidatePath("/portal");
  if (id) refreshCampaign(id);
  revalidatePath("/careers");
}

export async function saveCampaign(
  id: string | null,
  input: Partial<CampaignInput>,
): Promise<HiringResult<string>> {
  if (!(await mayEdit())) return fail(VIEW_ONLY);
  if (id !== null && !isUuid(id)) return fail("That campaign was not found.");
  const parsed = parseCampaign(input ?? {});
  if (!parsed.ok) return parsed;
  const { title, location, workType, about, questions } = parsed.value;
  const fields = { title, location, work_type: workType, about, questions };

  const supabase = await createClient();
  if (id) {
    const { data, error } = await supabase
      .from("app_hiring_campaigns")
      .update(fields)
      .eq("id", id)
      .select("id");
    if (error || !data?.length) return fail("The campaign could not be saved.");
    refresh(id);
    return { ok: true, data: id };
  }

  // The link is made from the title once and kept, so a shared link never
  // breaks when the title changes.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { data, error } = await supabase
      .from("app_hiring_campaigns")
      .insert({ ...fields, slug: slugFor(title) })
      .select("id")
      .single();
    if (data) {
      refresh(data.id);
      return { ok: true, data: data.id as string };
    }
    if (error?.code !== "23505") break;
  }
  return fail("The campaign could not be made. Try again.");
}

export async function setCampaignOpen(
  id: string,
  open: boolean,
): Promise<HiringResult> {
  if (!(await mayEdit())) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That campaign was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_hiring_campaigns")
    .update({ is_open: Boolean(open) })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) return fail("The campaign could not be changed.");
  refresh(id);
  return { ok: true, data: null };
}

export async function deleteCampaign(id: string): Promise<HiringResult> {
  if (!(await mayEdit())) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That campaign was not found.");
  const supabase = await createClient();
  const { data: files } = await supabase
    .from("app_hiring_applications")
    .select("cv_path")
    .eq("campaign_id", id);
  const { data, error } = await supabase
    .from("app_hiring_campaigns")
    .delete()
    .eq("id", id)
    .select("id");
  if (error || !data?.length) return fail("The campaign could not be deleted.");
  const paths = (files ?? []).map((row) => String(row.cv_path));
  if (paths.length) after(() => removeStoragePaths(CV_BUCKET, paths));
  refresh();
  return { ok: true, data: null };
}

// Used from the dashboard and from the client portal. The row rules decide:
// the Hiring tab with Write, or this campaign given with "can change status".
export async function setApplicationStatus(
  id: string,
  status: string,
): Promise<HiringResult> {
  if (!isUuid(id) || !isStatus(status)) return fail("Pick a status.");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return fail("Sign in again.");
  const { data, error } = await supabase
    .from("app_hiring_applications")
    .update({ status })
    .eq("id", id)
    .select("campaign_id");
  if (error) return fail("The status could not be saved.");
  if (!data?.length) return fail(VIEW_ONLY);
  refresh(String(data[0].campaign_id));
  return { ok: true, data: null };
}

export async function deleteApplication(id: string): Promise<HiringResult> {
  if (!(await mayEdit())) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That application was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_hiring_applications")
    .delete()
    .eq("id", id)
    .select("campaign_id, cv_path");
  if (error || !data?.length)
    return fail("The application could not be deleted.");
  after(() => removeStoragePaths(CV_BUCKET, [String(data[0].cv_path)]));
  refresh(String(data[0].campaign_id));
  return { ok: true, data: null };
}

// Access to single campaigns, for a team member or someone outside the team.

export type GiveAccessInput = {
  campaignIds: string[];
  // A team member, or else someone outside the team.
  teamId?: string | null;
  outside?: Partial<OutsidePerson> | null;
  canChange: boolean;
};

export type GiveAccessDone = { message: string; link: string | null };

type Person =
  | { kind: "team"; id: string; email: string; fullName: string }
  | {
      kind: "outside";
      id: string;
      email: string;
      fullName: string;
      activated: boolean;
    };

const listOf = (items: string[]) =>
  items.length < 2
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

async function findPerson(
  input: GiveAccessInput,
  ownerId: string,
): Promise<HiringResult<Person>> {
  const supabase = await createClient();

  if (input.teamId) {
    if (!isUuid(input.teamId)) return fail("Pick a team member.");
    const { data } = await supabase
      .from("app_profiles")
      .select("id, full_name, email")
      .eq("id", input.teamId)
      .eq("is_active", true)
      .is("archived_at", null)
      .maybeSingle();
    if (!data) return fail("That team member was not found.");
    return {
      ok: true,
      data: {
        kind: "team",
        id: String(data.id),
        email: String(data.email ?? ""),
        fullName: String(data.full_name),
      },
    };
  }

  const parsed = parseOutsidePerson(input.outside ?? {});
  if (!parsed.ok) return parsed;
  const { email, fullName } = parsed.value;

  // An address that already belongs to the team gets the team member.
  const { data: member } = await supabase
    .from("app_profiles")
    .select("id, full_name, email, is_active, archived_at")
    .eq("email", email)
    .maybeSingle();
  if (member) {
    if (!member.is_active || member.archived_at)
      return fail("That address belongs to a deactivated team account.");
    return {
      ok: true,
      data: {
        kind: "team",
        id: String(member.id),
        email,
        fullName: String(member.full_name),
      },
    };
  }

  if (!adminConfigured())
    return fail("SUPABASE_SECRET_KEY is not set, so accounts cannot be made.");
  const ensured = await ensureClientAccount(email, fullName, ownerId);
  if (!ensured.ok) return fail(ensured.message);

  const { data: account } = await supabase
    .from("app_client_users")
    .select("id, full_name, activated_at, archived_at")
    .eq("id", ensured.id)
    .maybeSingle();
  if (!account) return fail("The account could not be made. Try again.");
  if (account.archived_at)
    return fail("That person's portal account is archived. Restore it first.");
  return {
    ok: true,
    data: {
      kind: "outside",
      id: String(account.id),
      email,
      fullName: String(account.full_name || fullName),
      activated: Boolean(account.activated_at),
    },
  };
}

export async function giveHiringAccess(
  input: GiveAccessInput,
): Promise<HiringResult<GiveAccessDone>> {
  const viewer = await requireTab("hiring");
  if (!canChange(viewer, "hiring")) return fail(VIEW_ONLY);

  const ids = [
    ...new Set((input?.campaignIds ?? []).filter((id) => isUuid(id))),
  ].slice(0, 100);
  if (!ids.length) return fail("Pick at least one campaign.");
  const allowChange = Boolean(input?.canChange);

  const supabase = await createClient();
  const { data: campaigns } = await supabase
    .from("app_hiring_campaigns")
    .select("id, title")
    .in("id", ids);
  if (!campaigns || campaigns.length !== ids.length)
    return fail("A campaign was not found. Refresh and try again.");

  const found = await findPerson(
    input ?? { campaignIds: ids, canChange: false },
    viewer.id,
  );
  if (!found.ok) return found;
  const person = found.data;

  // Updates only change "can change status", so a grant never moves rows.
  const column = person.kind === "team" ? "profile_id" : "client_user_id";
  const { data: existing, error: readError } = await supabase
    .from("app_hiring_access")
    .select("id, campaign_id")
    .eq(column, person.id)
    .in("campaign_id", ids);
  if (readError) return fail("Access could not be saved.");
  const had = new Map(
    (existing ?? []).map((row) => [String(row.campaign_id), String(row.id)]),
  );
  const fresh = ids.filter((id) => !had.has(id));
  if (fresh.length) {
    const { error } = await supabase.from("app_hiring_access").insert(
      fresh.map((id) => ({
        campaign_id: id,
        [column]: person.id,
        can_change: allowChange,
      })),
    );
    if (error) return fail("Access could not be saved.");
  }
  if (had.size) {
    const { error } = await supabase
      .from("app_hiring_access")
      .update({ can_change: allowChange })
      .in("id", [...had.values()]);
    if (error) return fail("Access could not be saved.");
  }
  ids.forEach((id) => refresh(id));

  const named = listOf(
    ids.map((id) =>
      String(campaigns.find((row) => row.id === id)?.title ?? ""),
    ),
  );
  const given = `${person.fullName} can now see ${named}.`;

  if (!person.email)
    return {
      ok: true,
      data: {
        message: `${given} They have no email address on record, so tell them yourself.`,
        link: null,
      },
    };

  const base = await resolveLinkBase();
  if (!base.ok)
    return {
      ok: true,
      data: {
        message: `${given} No email was sent: ${linkBaseMessage(base.reason)}`,
        link: null,
      },
    };

  const can = allowChange
    ? "see the applicants and their CVs, follow the interview guide, score your interviews and update their status"
    : "see the applicants and open their CVs";
  const intro = [
    `Hi ${firstName(person.fullName)},`,
    `${viewer.fullName} gave you access to the applicants for ${named} at Gamma Developers. You can ${can}.`,
    "Their details and CVs are private, so please keep them to yourself.",
  ];
  const subject = `Applicants for ${named} at Gamma Developers`;

  let link: string;
  let how: { text?: string; button: string };
  if (person.kind === "team") {
    link =
      ids.length === 1
        ? `${base.origin}/hiring/${ids[0]}`
        : `${base.origin}/hiring`;
    how = { button: "Open the applicants" };
  } else if (person.activated) {
    link = `${base.origin}/portal/sign-in`;
    how = {
      text: "Sign in with this email address and the password you already use.",
      button: "Sign in",
    };
  } else {
    const token = await generatePasswordToken(person.email);
    if (!token.ok)
      return {
        ok: true,
        data: {
          message: `${given} No email was sent: no set-password link could be made (${token.message}).`,
          link: null,
        },
      };
    link = `${base.origin}/set-password?token=${encodeURIComponent(token.token)}&email=${encodeURIComponent(person.email)}&id=${person.id}&kind=client`;
    await supabase
      .from("app_client_users")
      .update({ password_link_pending: true })
      .eq("id", person.id);
    how = {
      text: "Set a password first. After that, sign in with this email address and the password you chose.",
      button: "Set a password",
    };
  }

  const sent = await sendEmail({
    to: person.email,
    ...finish(subject, {
      origin: base.origin,
      preheader: `${viewer.fullName} gave you access to the applicants for ${named}.`,
      eyebrow: "Hiring",
      heading: "You can see the applicants now",
      intro: [...intro, ...(how.text ? [how.text] : [])],
      when: null,
      rows: [],
      button: { label: how.button, href: link },
      links: [],
      quiet: null,
    }),
  });
  if (!sent.sent) {
    const why =
      sent.reason === "not-configured"
        ? "email is not set up here"
        : "the email service refused it";
    return {
      ok: true,
      data: {
        message: `${given} The email was not sent (${why}), so copy this link and send it to them yourself.`,
        link,
      },
    };
  }
  if (person.kind === "outside" && !person.activated) {
    await supabase
      .from("app_client_users")
      .update({ invited_at: new Date().toISOString() })
      .eq("id", person.id);
  }
  return {
    ok: true,
    data: { message: `${given} Email sent to ${person.email}.`, link: null },
  };
}

export async function setHiringAccessLevel(
  accessId: string,
  allowChange: boolean,
): Promise<HiringResult> {
  if (!(await mayEdit())) return fail(VIEW_ONLY);
  if (!isUuid(accessId)) return fail("That access was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_hiring_access")
    .update({ can_change: Boolean(allowChange) })
    .eq("id", accessId)
    .select("campaign_id");
  if (error || !data?.length) return fail("Access could not be changed.");
  refresh(String(data[0].campaign_id));
  return { ok: true, data: null };
}

export async function removeHiringAccess(
  accessId: string,
): Promise<HiringResult> {
  if (!(await mayEdit())) return fail(VIEW_ONLY);
  if (!isUuid(accessId)) return fail("That access was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_hiring_access")
    .delete()
    .eq("id", accessId)
    .select("campaign_id");
  if (error || !data?.length) return fail("Access could not be removed.");
  refresh(String(data[0].campaign_id));
  return { ok: true, data: null };
}

// The interview guide of a campaign: written by whoever runs the campaign.
export async function saveInterviewGuide(
  campaignId: string,
  input: Partial<InterviewGuide>,
): Promise<HiringResult> {
  if (!(await mayEdit())) return fail(VIEW_ONLY);
  if (!isUuid(campaignId)) return fail("That campaign was not found.");
  const parsed = parseGuide(input ?? {});
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_hiring_campaigns")
    .update({
      interview_process: parsed.value.process,
      interview_guide: parsed.value.questions,
    })
    .eq("id", campaignId)
    .select("id");
  if (error || !data?.length) return fail("The guide could not be saved.");
  refresh(campaignId);
  return { ok: true, data: null };
}

// The wording of the emails this campaign's candidates get.
export async function saveEmails(
  id: string,
  input: { from: string; texts: EmailTexts },
): Promise<HiringResult> {
  if (!(await mayEdit())) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That campaign was not found.");
  const parsed = parseEmails(input ?? {});
  if (!parsed.ok)
    return fail(`${EMAILS[parsed.kind].label}: ${parsed.message}`);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_hiring_campaigns")
    .update({ invite_from: parsed.value.from, emails: parsed.value.texts })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) return fail("The emails could not be saved.");
  refresh(id);
  return { ok: true, data: null };
}

// One interview of an applicant. From the dashboard and the client portal;
// the row rules decide who may add one (the Hiring tab with Write, or an
// Interviewer on this campaign) and only ever as themselves.
export async function saveInterview(
  applicationId: string,
  interviewId: string | null,
  input: Partial<InterviewInput>,
): Promise<HiringResult> {
  if (!isUuid(applicationId)) return fail("That applicant was not found.");
  if (interviewId !== null && !isUuid(interviewId))
    return fail("That interview was not found.");
  const parsed = parseInterview(input ?? {});
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return fail("Sign in again.");

  const { heldOn, score, verdict, notes, videoLink, transcript, answers } =
    parsed.value;
  const fields = {
    held_on: heldOn,
    score,
    verdict,
    notes,
    video_link: videoLink,
    transcript,
    answers,
  };

  const query = interviewId
    ? supabase
        .from("app_hiring_interviews")
        .update(fields)
        .eq("id", interviewId)
        .select("campaign_id")
    : supabase
        .from("app_hiring_interviews")
        .insert({ ...fields, application_id: applicationId })
        .select("campaign_id");
  const { data, error } = await query;
  if (error) {
    return fail(
      error.code === "42501"
        ? "Only an Interviewer on this campaign can add interviews."
        : "The interview could not be saved.",
    );
  }
  if (!data?.length) return fail("Only the person who held it can change it.");
  refresh(String(data[0].campaign_id));
  return { ok: true, data: null };
}

export async function deleteInterview(id: string): Promise<HiringResult> {
  if (!isUuid(id)) return fail("That interview was not found.");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return fail("Sign in again.");
  const { data, error } = await supabase
    .from("app_hiring_interviews")
    .delete()
    .eq("id", id)
    .select("campaign_id");
  if (error || !data?.length)
    return fail("The interview could not be deleted.");
  refresh(String(data[0].campaign_id));
  return { ok: true, data: null };
}
