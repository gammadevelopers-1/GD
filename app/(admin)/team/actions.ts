"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAccounts } from "@/data/auth";
import { DOCUMENTS_BUCKET } from "@/data/employees";
import { linkBaseMessage, resolveLinkBase } from "@/lib/invites/base-url";
import { createClient } from "@/lib/supabase/server";
import {
  adminConfigured,
  createInternalAuthUser,
  deleteAuthUser,
  generatePasswordToken,
} from "@/lib/supabase/admin";
import { generatePassword } from "@/lib/portal/password";
import { sendEmail } from "@/lib/notifications/send";
import { passwordLink } from "@/lib/team/password-link";
import { buildInviteEmail } from "@/lib/team/invite-email";
import { withInviteLink } from "@/lib/invites/email";
import {
  ONE_OWNER,
  type TeamFormState,
  type TeamRole,
  fromTeamRole,
  readTeamForm,
  toTeamRole,
  teamFormError,
  teamFormSuccess,
  validateTeamRecord,
} from "@/lib/team/records";
import {
  type SimpleFormState,
  formError,
  formSuccess,
} from "@/lib/projects/form-state";
import { readTabAccess, type TabAccess } from "@/lib/team/tabs";
import { isUuid } from "@/lib/projects/validation";

export type InviteDraft = {
  profileId: string;
  fullName: string;
  email: string;
  subject: string;
  body: string;
};

export type CreateTeamState = TeamFormState & { draft?: InviteDraft };

export type InviteState = SimpleFormState & { link?: string };

function refresh(profileId?: string) {
  revalidatePath("/team");
  revalidatePath("/employees");
  revalidatePath("/attendance");
  if (profileId) revalidatePath(`/employees/${profileId}`);
}

function joinNames(names: string[]) {
  if (names.length < 3) return names.join(" and ");
  return `${names.slice(0, -1).join(", ")}, and ${names.at(-1)}`;
}

// Which companies a portal account can still be reached through. A portal
// account is not owned by one client -- it is reached through whichever
// projects it holds access to -- so "I deleted that client" can leave the
// address held by a company the owner never thought to look at.
async function clientsHoldingAccount(clientUserId: string) {
  const supabase = await createClient();

  const { data: grants } = await supabase
    .from("app_project_client_access")
    .select("project_id")
    .eq("client_user_id", clientUserId)
    .is("revoked_at", null);

  const projectIds = (grants ?? []).map((grant) => String(grant.project_id));
  if (!projectIds.length) return [];

  const { data: projects } = await supabase
    .from("app_projects")
    .select("client_id")
    .in("id", projectIds);

  const clientIds = [
    ...new Set(
      (projects ?? [])
        .map((project) => project.client_id)
        .filter(Boolean)
        .map(String),
    ),
  ];
  if (!clientIds.length) return [];

  const { data: clients } = await supabase
    .from("app_clients")
    .select("name")
    .in("id", clientIds)
    .order("name");

  return (clients ?? []).map((client) => String(client.name));
}

async function addressIsTaken(email: string) {
  const supabase = await createClient();

  const [profile, clientUser, pendingClient] = await Promise.all([
    supabase.from("app_profiles").select("id").eq("email", email).maybeSingle(),
    supabase
      .from("app_client_users")
      .select("id, archived_at")
      .eq("email", email)
      .maybeSingle(),
    supabase
      .from("app_client_registrations")
      .select("email")
      .eq("email", email)
      .maybeSingle(),
  ]);

  if (profile.data) return "Someone on the team already uses that address.";

  if (clientUser.data) {
    const holders = await clientsHoldingAccount(String(clientUser.data.id));
    const where = holders.length ? ` under ${joinNames(holders)}` : "";

    if (clientUser.data.archived_at) {
      return `That address is an archived portal account${where}. Archiving keeps the sign-in, so delete the account${where || " under its client"} to free the address.`;
    }
    return holders.length
      ? `That address is the portal sign-in for ${joinNames(holders)}. Delete that account there to free it for a team account.`
      : "That address belongs to a client portal account, so it cannot also be a team account.";
  }

  if (pendingClient.data) {
    return "A client portal invite is already in flight for that address. Finish or cancel it first.";
  }
  return null;
}

function readAccess(role: TeamRole, formData: FormData) {
  try {
    return readTabAccess(
      role,
      JSON.parse(String(formData.get("access") ?? "{}")),
    );
  } catch {
    return {};
  }
}

export async function createTeamMember(
  formData: FormData,
): Promise<CreateTeamState> {
  const viewer = await requireAccounts();
  const values = readTeamForm(formData);
  const { errors, parsed } = validateTeamRecord(values);

  if (!parsed) {
    return teamFormError("Check the form.", errors, values);
  }

  if (!adminConfigured()) {
    return teamFormError(
      "SUPABASE_SECRET_KEY is not set, so accounts cannot be created yet.",
      {},
      values,
    );
  }

  if (parsed.role === "owner")
    return teamFormError(ONE_OWNER, { role: ONE_OWNER }, values);

  const taken = await addressIsTaken(parsed.email);
  if (taken) return teamFormError(taken, { email: taken }, values);

  const access = fromTeamRole(parsed.role);
  const created = await createInternalAuthUser({
    email: parsed.email,
    fullName: parsed.fullName,
    // An Admin starts as a member, so nobody is a Super Admin even for a moment.
    role: parsed.role === "admin" ? "member" : access.role,
    password: generatePassword(),
  });

  if (!created.ok) {
    return teamFormError(
      created.message.toLowerCase().includes("already")
        ? "An account already exists for that address on another part of the platform."
        : created.message,
      {},
      values,
    );
  }

  const supabase = await createClient();

  const { data: profile } = await supabase
    .from("app_profiles")
    .select("id, role")
    .eq("id", created.id)
    .maybeSingle();

  if (!profile) {
    return teamFormError(
      "That account was not created as an internal account. Nothing was saved.",
      {},
      values,
    );
  }

  const { data: settled, error: profileError } = await supabase
    .from("app_profiles")
    .update({
      first_name: parsed.firstName,
      last_name: parsed.lastName,
      email: parsed.email,
      role: access.role,
      member_type: access.memberType,
      job_title: parsed.jobTitle,
      tab_access: readAccess(parsed.role, formData),
      created_by: viewer.id,
    })
    .eq("id", created.id)
    .select("role")
    .maybeSingle();

  if (profileError || settled?.role !== access.role) {
    await supabase
      .from("app_profiles")
      .update({ archived_at: new Date().toISOString(), is_active: false })
      .eq("id", created.id);
    return teamFormError(
      "The account was created but its details could not be saved, so it has been archived. Try again.",
      {},
      values,
    );
  }

  refresh(created.id);
  const base = await resolveLinkBase();

  return {
    ...teamFormSuccess(`${parsed.fullName} was added.`),
    draft: {
      profileId: created.id,
      fullName: parsed.fullName,
      email: parsed.email,
      ...buildInviteEmail({
        fullName: parsed.fullName,
        role: parsed.role,
        invitedBy: viewer.fullName,
        origin: base.ok ? base.origin : null,
      }),
    },
  };
}

export async function updateTeamMember(
  profileId: string,
  formData: FormData,
): Promise<TeamFormState> {
  const viewer = await requireAccounts();
  if (!isUuid(profileId)) return teamFormError("That person was not found.");

  const values = readTeamForm(formData);
  const { errors, parsed } = validateTeamRecord(values);

  if (!parsed) {
    return teamFormError("Check the form.", errors, values);
  }

  const supabase = await createClient();
  const { data: current } = await supabase
    .from("app_profiles")
    .select("id, email, role, member_type")
    .eq("id", profileId)
    .maybeSingle();

  if (!current) return teamFormError("That person was not found.");

  if (current.email && String(current.email) !== parsed.email) {
    const message = "A sign-in address cannot be changed here.";
    return teamFormError(message, { email: message }, values);
  }

  const access = fromTeamRole(parsed.role);
  const before = toTeamRole(current.role, current.member_type);
  if (parsed.role === "owner" && before !== "owner")
    return teamFormError(ONE_OWNER, { role: ONE_OWNER }, values);
  if (profileId === viewer.id && parsed.role !== before) {
    const message = "You cannot change your own role.";
    return teamFormError(message, { role: message }, values);
  }

  const { error: profileError } = await supabase
    .from("app_profiles")
    .update({
      first_name: parsed.firstName,
      last_name: parsed.lastName,
      display_name: null,
      role: access.role,
      member_type: access.memberType,
      job_title: parsed.jobTitle,
      tab_access: readAccess(parsed.role, formData),
    })
    .eq("id", profileId);

  if (profileError) return teamFormError("Those details could not be saved.");

  refresh(profileId);
  return teamFormSuccess("Saved.");
}

// Only what they can open. The name and role are saved with updateTeamMember.
export async function saveTeamAccess(
  profileId: string,
  access: TabAccess,
): Promise<SimpleFormState> {
  await requireAccounts();
  if (!isUuid(profileId)) return formError("That person was not found.");
  const supabase = await createClient();
  const { data: current } = await supabase
    .from("app_profiles")
    .select("role, member_type")
    .eq("id", profileId)
    .maybeSingle();
  if (!current) return formError("That person was not found.");
  const { data, error } = await supabase
    .from("app_profiles")
    .update({
      tab_access: readTabAccess(
        toTeamRole(current.role, current.member_type),
        access,
      ),
    })
    .eq("id", profileId)
    .select("id");
  if (error || !data.length) return formError("The access was not saved.");
  refresh(profileId);
  return formSuccess("Saved.");
}

export async function sendInvite(
  _state: InviteState,
  formData: FormData,
): Promise<InviteState> {
  await requireAccounts();
  const profileId = String(formData.get("profileId") ?? "");
  const subject = String(formData.get("subject") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();

  if (!isUuid(profileId)) return formError("That person was not found.");
  if (!subject) return formError("Give the email a subject.");
  if (!body) return formError("The message cannot be empty.");
  if (!adminConfigured()) {
    return formError("SUPABASE_SECRET_KEY is not set, so no link can be made.");
  }

  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("app_profiles")
    .select("id, full_name, email, archived_at")
    .eq("id", profileId)
    .maybeSingle();

  if (!profile?.email) {
    return formError("That person has no email address on record.");
  }
  if (profile.archived_at) {
    return formError("That person is deactivated.");
  }

  const email = String(profile.email);
  const base = await resolveLinkBase();
  if (!base.ok) return formError(linkBaseMessage(base.reason));

  const token = await generatePasswordToken(email);
  if (!token.ok) return formError(token.message);

  const link = passwordLink(base.origin, {
    id: profileId,
    email,
    token: token.token,
  });

  await supabase
    .from("app_profiles")
    .update({ password_link_pending: true })
    .eq("id", profileId);

  const result = await sendEmail({
    to: email,
    subject,
    body: withInviteLink(body, link),
  });

  if (!result.sent) {
    return {
      ...formError(
        result.reason === "not-configured"
          ? "Email is not configured (RESEND_API_KEY and NOTIFICATIONS_FROM), so nothing was sent. Copy the link below and send it yourself."
          : `The email service refused it (${result.detail ?? "no detail"}). Copy the link below and send it yourself.`,
      ),
      link,
    };
  }

  const { error } = await supabase
    .from("app_profiles")
    .update({ invited_at: new Date().toISOString() })
    .eq("id", profileId);

  if (error) {
    return formSuccess(
      `Sent to ${email}, but the record was not stamped as invited.`,
    );
  }

  refresh(profileId);
  return formSuccess(`Sent to ${email}.`);
}

export async function setTeamMemberArchived(formData: FormData) {
  const viewer = await requireAccounts();
  const profileId = String(formData.get("profileId") ?? "");
  const archived = String(formData.get("archived") ?? "") === "1";
  if (!isUuid(profileId) || profileId === viewer.id) return;

  const supabase = await createClient();
  const { error } = await supabase
    .from("app_profiles")
    .update({
      archived_at: archived ? new Date().toISOString() : null,
      is_active: !archived,
    })
    .eq("id", profileId);
  if (archived && !error)
    await supabase.rpc("app_revoke_user_sessions", {
      target_profile_id: profileId,
    });

  refresh(profileId);
}

export async function deleteTeamMember(
  _state: SimpleFormState,
  formData: FormData,
): Promise<SimpleFormState> {
  const viewer = await requireAccounts();
  const profileId = String(formData.get("profileId") ?? "");

  if (!isUuid(profileId)) return formError("That person was not found.");
  if (profileId === viewer.id) {
    return formError("You cannot delete your own account.");
  }

  const force = formData.get("force") === "1";
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    force ? "app_force_delete_team_member" : "app_delete_team_member",
    { target: profileId },
  );

  if (error) return formError(error.message);

  const paths = Array.isArray(data) ? data.map(String).filter(Boolean) : [];
  if (paths.length) {
    await supabase.storage.from(DOCUMENTS_BUCKET).remove(paths);
  }

  if (adminConfigured()) await deleteAuthUser(profileId);

  refresh();
  redirect(formData.get("back") === "/employees" ? "/employees" : "/team");
}
