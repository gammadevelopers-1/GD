"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/app/(admin)/tasks/actions";
import { requireRole } from "@/data/auth";
import { ensureClientAccount } from "@/lib/clients/account";
import {
  projectAddedEmail,
  projectInviteEmail,
} from "@/lib/clients/project-email";
import { linkBaseMessage, resolveLinkBase } from "@/lib/invites/base-url";
import { sendEmail } from "@/lib/notifications/send";
import { isUuid } from "@/lib/projects/validation";
import { adminConfigured, generatePasswordToken } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const fail = (error: string) => ({ ok: false as const, error });

// The link is given back too, so it can be sent by hand when the email does not arrive.
export type ClientInvite = { sent: boolean; link: string; email: string };

async function sendLink(
  projectId: string,
  clientId: string,
  invitedBy: string,
  newPassword: boolean,
): Promise<ActionResult<ClientInvite>> {
  const base = await resolveLinkBase();
  if (!base.ok) return fail(linkBaseMessage(base.reason));

  const supabase = await createClient();
  const { data } = await supabase
    .from("app_work_project_clients")
    .select(
      "project:project_id(name), client:client_id(id, email, full_name, activated_at)",
    )
    .eq("project_id", projectId)
    .eq("client_id", clientId)
    .maybeSingle();
  const project = data?.project as unknown as { name: string } | null;
  const client = data?.client as unknown as {
    id: string;
    email: string;
    full_name: string | null;
    activated_at: string | null;
  } | null;
  if (!project || !client) return fail("That client was not found.");

  const letter = {
    fullName: client.full_name || client.email,
    projectName: project.name,
    invitedBy,
  };
  let link = `${base.origin}/portal`;
  let email = projectAddedEmail(letter, link);
  if (newPassword || !client.activated_at) {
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
      project: projectId,
    });
    link = `${base.origin}/set-password?${query}`;
    email = projectInviteEmail(letter, link, `${base.origin}/login`);
  }

  const result = await sendEmail({ to: client.email, ...email });
  if (!result.sent)
    console.error("[client invite]", result.reason, result.detail ?? "");
  return { ok: true, data: { sent: result.sent, link, email: client.email } };
}

export async function inviteProjectClient(
  projectId: string,
  input: { name: string; email: string },
): Promise<ActionResult<ClientInvite>> {
  const viewer = await requireRole(["owner"]);
  if (!isUuid(projectId)) return fail("That project was not found.");
  const name = String(input?.name ?? "")
    .trim()
    .slice(0, 120);
  const email = String(input?.email ?? "")
    .trim()
    .toLowerCase();
  if (!name) return fail("Write the client's name.");
  if (!EMAIL.test(email)) return fail("That email does not look right.");
  if (!adminConfigured())
    return fail("SUPABASE_SECRET_KEY is not set, so accounts cannot be made.");

  const account = await ensureClientAccount(email, name, viewer.id);
  if (!account.ok) return fail(account.message);

  const supabase = await createClient();
  // Someone archived before gets in again when invited again.
  await supabase
    .from("app_client_users")
    .update({ archived_at: null })
    .eq("id", account.id)
    .not("archived_at", "is", null);
  const { error } = await supabase
    .from("app_work_project_clients")
    .insert({ project_id: projectId, client_id: account.id });
  if (error)
    return fail(
      error.code === "23505"
        ? "They are already on this project."
        : "The client was not added. Try again.",
    );
  revalidatePath(`/tasks/projects/${projectId}`);
  return sendLink(projectId, account.id, viewer.fullName, false);
}

export async function resendClientLink(
  projectId: string,
  clientId: string,
): Promise<ActionResult<ClientInvite>> {
  const viewer = await requireRole(["owner"]);
  if (!isUuid(projectId) || !isUuid(clientId))
    return fail("That client was not found.");
  return sendLink(projectId, clientId, viewer.fullName, true);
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
