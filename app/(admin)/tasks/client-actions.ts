"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/app/(admin)/tasks/actions";
import { requireRole } from "@/data/auth";
import { withoutSpaces } from "@/lib/auth/spaces";
import { ensureClientAccount } from "@/lib/clients/account";
import {
  projectAddedEmail,
  projectInviteEmail,
  projectPasswordEmail,
} from "@/lib/clients/project-email";
import { linkBaseMessage, resolveLinkBase } from "@/lib/invites/base-url";
import type { InviteEmail } from "@/lib/invites/email";
import { sendEmail } from "@/lib/notifications/send";
import { isUuid } from "@/lib/projects/validation";
import {
  adminConfigured,
  generatePasswordToken,
  setAuthPassword,
} from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { PASSWORD_MIN } from "@/lib/team/records";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const fail = (error: string) => ({ ok: false as const, error });

// "copy" can be sent by hand when the email does not arrive.
export type ClientInvite = {
  kind: "password" | "added" | "link";
  sent: boolean;
  email: string;
  copy: string;
};

// sara.khan@shop.com is "Sara Khan" in the chat.
function nameFrom(email: string) {
  const local = email.split("@")[0];
  const words = local.split(/[^\p{L}]+/u).filter(Boolean);
  return (
    words
      .map((word) => word[0].toUpperCase() + word.slice(1))
      .join(" ")
      .slice(0, 120) || local
  );
}

async function send(
  to: string,
  email: InviteEmail,
  invite: Pick<ClientInvite, "kind" | "copy">,
): Promise<ActionResult<ClientInvite>> {
  const result = await sendEmail({ to, ...email });
  if (!result.sent)
    console.error("[client invite]", result.reason, result.detail ?? "");
  return { ok: true, data: { ...invite, sent: result.sent, email: to } };
}

export async function inviteProjectClient(
  projectId: string,
  input: { email: string; password: string },
): Promise<ActionResult<ClientInvite>> {
  const viewer = await requireRole(["owner"]);
  if (!isUuid(projectId)) return fail("That project was not found.");
  const email = withoutSpaces(input?.email).toLowerCase();
  const password = withoutSpaces(input?.password);
  if (!EMAIL.test(email)) return fail("That email does not look right.");
  if (password.length < PASSWORD_MIN)
    return fail(`Use a password of at least ${PASSWORD_MIN} characters.`);
  if (!adminConfigured())
    return fail("SUPABASE_SECRET_KEY is not set, so accounts cannot be made.");
  const base = await resolveLinkBase();
  if (!base.ok) return fail(linkBaseMessage(base.reason));

  const supabase = await createClient();
  const { data: project } = await supabase
    .from("app_work_projects")
    .select("name")
    .eq("id", projectId)
    .maybeSingle();
  if (!project) return fail("That project was not found.");

  const account = await ensureClientAccount(
    email,
    nameFrom(email),
    viewer.id,
    password,
  );
  if (!account.ok) return fail(account.message);

  const { data: person } = await supabase
    .from("app_client_users")
    .select("activated_at, full_name")
    .eq("id", account.id)
    .maybeSingle();
  if (!person) return fail("The client was not added. Try again.");
  // A password that is already in use on another project stays.
  const keeps = Boolean(person.activated_at);

  const { error } = await supabase
    .from("app_work_project_clients")
    .insert({ project_id: projectId, client_id: account.id });
  if (error)
    return fail(
      error.code === "23505"
        ? "They are already on this project."
        : "The client was not added. Try again.",
    );
  if (!keeps && !account.isNew) {
    const saved = await setAuthPassword(account.id, password);
    if (!saved.ok) {
      await supabase
        .from("app_work_project_clients")
        .delete()
        .eq("project_id", projectId)
        .eq("client_id", account.id);
      return fail("The password was not saved. Try again.");
    }
  }
  // Someone archived before gets in again when invited again.
  await supabase
    .from("app_client_users")
    .update({
      archived_at: null,
      ...(keeps ? null : { invited_at: new Date().toISOString() }),
    })
    .eq("id", account.id);
  revalidatePath(`/tasks/projects/${projectId}`);

  const letter = {
    projectName: String(project.name),
    invitedBy: viewer.fullName,
  };
  if (keeps) {
    const link = `${base.origin}/portal`;
    const fullName = person.full_name || email;
    return send(email, projectAddedEmail({ ...letter, fullName }, link), {
      kind: "added",
      copy: link,
    });
  }
  const details = [
    `${base.origin}/portal/sign-in`,
    `Email: ${email}`,
    `Password: ${password}`,
  ].join("\n");
  return send(email, projectPasswordEmail(letter, details), {
    kind: "password",
    copy: details,
  });
}

// For a client who lost the password. They choose a new one themselves.
export async function resendClientLink(
  projectId: string,
  clientId: string,
): Promise<ActionResult<ClientInvite>> {
  const viewer = await requireRole(["owner"]);
  if (!isUuid(projectId) || !isUuid(clientId))
    return fail("That client was not found.");
  const base = await resolveLinkBase();
  if (!base.ok) return fail(linkBaseMessage(base.reason));

  const supabase = await createClient();
  const { data } = await supabase
    .from("app_work_project_clients")
    .select("project:project_id(name), client:client_id(id, email, full_name)")
    .eq("project_id", projectId)
    .eq("client_id", clientId)
    .maybeSingle();
  const project = data?.project as unknown as { name: string } | null;
  const client = data?.client as unknown as {
    id: string;
    email: string;
    full_name: string | null;
  } | null;
  if (!project || !client) return fail("That client was not found.");

  const token = await generatePasswordToken(client.email);
  if (!token.ok) return fail("The link could not be made. Try again.");
  // Without this the page says a password is already set.
  const { error } = await supabase
    .from("app_client_users")
    .update({
      password_link_pending: true,
      invited_at: new Date().toISOString(),
    })
    .eq("id", client.id);
  if (error) return fail("The link could not be made. Try again.");
  const query = new URLSearchParams({
    token: token.token,
    email: client.email,
    id: client.id,
    kind: "client",
  });
  const link = `${base.origin}/set-password?${query}`;
  const letter = {
    fullName: client.full_name || client.email,
    projectName: project.name,
    invitedBy: viewer.fullName,
  };
  return send(client.email, projectInviteEmail(letter, link), {
    kind: "link",
    copy: link,
  });
}

export async function removeProjectClient(
  projectId: string,
  clientId: string,
): Promise<ActionResult> {
  await requireRole(["owner"]);
  if (!isUuid(projectId) || !isUuid(clientId))
    return fail("That client was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_work_project_clients")
    .delete()
    .eq("project_id", projectId)
    .eq("client_id", clientId)
    .select("client_id");
  if (error || !data.length)
    return fail("The client was not removed. Try again.");
  revalidatePath(`/tasks/projects/${projectId}`);
  return { ok: true };
}
