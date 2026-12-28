"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { mayChange, VIEW_ONLY } from "@/data/auth";
import type { MeetingDraft } from "@/lib/clients/meeting";
import { tellMeeting } from "@/lib/clients/meeting-sync";
import { isUuid } from "@/lib/projects/validation";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };

const fail = (error: string) => ({ ok: false as const, error });

const problem = (error: { code: string; message: string }) =>
  error.code === "P0001" || error.code === "42501"
    ? error.message
    : "The meeting was not saved. Try again.";

const refresh = (projectId: string) => {
  revalidatePath(`/tasks/projects/${projectId}`);
  revalidatePath("/dashboard");
};

export async function saveMeeting(
  projectId: string,
  id: string | null,
  draft: MeetingDraft,
  // False when only the note or link changed, so nobody gets an email about nothing.
  moved: boolean,
): Promise<Result> {
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(projectId) || (id !== null && !isUuid(id)))
    return fail("That meeting was not found.");
  if (!isUuid(String(draft.hostId)))
    return fail("Pick who the meeting is with.");
  const link = String(draft.link ?? "").trim();
  if (link && !/^https:\/\/\S+$/i.test(link))
    return fail("The link has to start with https://");
  if ([draft.startsAt, draft.endsAt].some((at) => Number.isNaN(Date.parse(at))))
    return fail("Pick a day and a time.");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_client_meeting_save", {
    target: id,
    payload: {
      project: projectId,
      host: draft.hostId,
      startsAt: draft.startsAt,
      endsAt: draft.endsAt,
      title: String(draft.title ?? "").slice(0, 160),
      link: link.slice(0, 1000),
      note: String(draft.note ?? "").slice(0, 2000),
    },
  });
  if (error) return fail(problem(error));
  after(() =>
    tellMeeting(String(data), id ? (moved ? "moved" : null) : "booked"),
  );
  refresh(projectId);
  return { ok: true };
}

export async function cancelMeeting(
  projectId: string,
  id: string,
): Promise<Result> {
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That meeting was not found.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_client_meeting_cancel", {
    target: id,
  });
  if (error) return fail(problem(error));
  after(() => tellMeeting(id, "cancelled"));
  refresh(projectId);
  return { ok: true };
}
