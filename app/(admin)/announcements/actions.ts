"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import type { ActionResult } from "@/app/(admin)/tasks/actions";
import { getLoginId, requireRole, requireViewer } from "@/data/auth";
import { getTeamDirectory } from "@/data/team";
import { ANNOUNCEMENT_MAX } from "@/lib/company/office";
import { resolveLinkBase } from "@/lib/invites/base-url";
import { pushNews, pushRead } from "@/lib/notifications/push";
import { sendEmail } from "@/lib/notifications/send";
import { isUuid } from "@/lib/projects/validation";
import { createClient } from "@/lib/supabase/server";

const fail = (error: string) => ({ ok: false as const, error });

// The email service takes two a second.
const EMAIL_GAP = 600;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function emailEveryone(to: string[], body: string, link: string | null) {
  const [first] = body.split("\n");
  const subject = first.length > 90 ? `${first.slice(0, 87)}...` : first;
  for (const address of to) {
    const letter = {
      to: address,
      subject,
      body: link ? `${body}\n\n${link}` : body,
    };
    let result = await sendEmail(letter);
    if (!result.sent) {
      await pause(EMAIL_GAP * 2);
      result = await sendEmail(letter);
    }
    if (!result.sent)
      console.error("[announcement]", result.reason, result.detail ?? "");
    await pause(EMAIL_GAP);
  }
}

export async function addAnnouncement(text: string): Promise<ActionResult> {
  const viewer = await requireRole(["owner"]);
  const body = String(text ?? "")
    .replace(/\r\n/g, "\n")
    .trim();
  if (!body) return fail("Write the announcement first.");
  if (body.length > ANNOUNCEMENT_MAX) return fail("That is too long.");

  const supabase = await createClient();
  const { error } = await supabase.from("app_announcements").insert({ body });
  if (error) return fail("The announcement was not sent. Try again.");

  const members = await getTeamDirectory(viewer);
  const emails = members.flatMap(({ id, email, isActive }) =>
    email && isActive && id !== viewer.id ? [email] : [],
  );
  const base = await resolveLinkBase();
  after(() =>
    Promise.all([
      pushNews(),
      emailEveryone(
        emails,
        body,
        base.ok ? `${base.origin}/announcements` : null,
      ),
    ]),
  );
  revalidatePath("/announcements");
  return { ok: true };
}

export async function deleteAnnouncement(id: string): Promise<ActionResult> {
  await requireRole(["owner"]);
  if (!isUuid(id)) return fail("That announcement was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_announcements")
    .delete()
    .eq("id", id)
    .select("id");
  if (error || !data.length)
    return fail("The announcement was not deleted. Try again.");
  revalidatePath("/announcements");
  return { ok: true };
}

// No id reads them all.
export async function readAnnouncement(id?: string) {
  const viewer = await requireViewer();
  if (id !== undefined && !isUuid(id)) return;
  const supabase = await createClient();
  await supabase.rpc("app_announcement_read", { target: id ?? null });
  const login = await getLoginId();
  after(() => pushRead(viewer.id, login));
}
