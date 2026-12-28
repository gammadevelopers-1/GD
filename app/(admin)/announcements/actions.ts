"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import type { ActionResult } from "@/app/(admin)/tasks/actions";
import { getLoginId, requireRole } from "@/data/auth";
import { requireChatter } from "@/data/team-chat";
import { ANNOUNCEMENT_MAX, type AnnouncementTo } from "@/lib/company/office";
import { resolveLinkBase } from "@/lib/invites/base-url";
import { pushNews, pushRead } from "@/lib/notifications/push";
import { sendEmail } from "@/lib/notifications/send";
import { isUuid } from "@/lib/projects/validation";
import { createClient } from "@/lib/supabase/server";
import { todayDay } from "@/lib/work/tasks";

const fail = (error: string) => ({ ok: false as const, error });

// The email service takes two a second.
const EMAIL_GAP = 600;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

type Mail = { email: string; client: boolean };

async function emailEveryone(
  list: Mail[],
  body: string,
  origin: string | null,
) {
  const [first] = body.split("\n");
  const subject = first.length > 90 ? `${first.slice(0, 87)}...` : first;
  for (const { email, client } of list) {
    const letter = {
      to: email,
      subject,
      body: origin
        ? `${body}\n\n${origin}${client ? "/portal" : "/announcements"}`
        : body,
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

export type AnnouncementInput = {
  body: string;
  to: AnnouncementTo;
  // null: 30 days from today.
  days: { from: string; to: string } | null;
};

const isDay = (day: unknown) => /^20\d{2}-\d{2}-\d{2}$/.test(String(day));

// Someone who is added later gets the alert and the email then.
export async function saveAnnouncement(
  id: string | null,
  input: AnnouncementInput,
): Promise<ActionResult<{ told: number }>> {
  await requireRole(["owner"]);
  if (id !== null && !isUuid(id))
    return fail("That announcement was not found.");
  const body = String(input.body ?? "")
    .replace(/\r\n/g, "\n")
    .trim();
  if (!body) return fail("Write the announcement first.");
  if (body.length > ANNOUNCEMENT_MAX) return fail("That is too long.");
  const { days, to } = input;
  if (days && !(isDay(days.from) && isDay(days.to)))
    return fail("Pick the dates again.");
  const people = Array.isArray(to?.people) ? to.people.filter(isUuid) : [];

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_announcement_save", {
    target: id,
    new_body: body,
    team: Boolean(to?.team),
    clients: Boolean(to?.clients),
    accounts: people,
    first_day: days?.from ?? todayDay(),
    last_day: days?.to ?? null,
  });
  if (error)
    return fail(
      error.code === "P0001"
        ? error.message
        : "The announcement was not saved. Try again.",
    );

  const list = (data ?? []) as Mail[];
  const base = await resolveLinkBase();
  after(() =>
    Promise.all([
      pushNews(),
      emailEveryone(list, body, base.ok ? base.origin : null),
    ]),
  );
  revalidatePath("/announcements");
  revalidatePath("/portal/project/[projectId]", "layout");
  return { ok: true, data: { told: list.length } };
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

// No id reads them all. Clients use it on their dashboard.
export async function readAnnouncement(id?: string) {
  const viewer = await requireChatter();
  if (id !== undefined && !isUuid(id)) return;
  const supabase = await createClient();
  await supabase.rpc("app_announcement_read", { target: id ?? null });
  const login = await getLoginId();
  after(() => pushRead(viewer.id, login));
}
