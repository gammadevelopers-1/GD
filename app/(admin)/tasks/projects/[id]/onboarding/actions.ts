"use server";

import { revalidatePath } from "next/cache";

import { mayChange, VIEW_ONLY } from "@/data/auth";
import { isUuid } from "@/lib/projects/validation";
import { checkDoc } from "@/lib/sales/brief";
import { createClient } from "@/lib/supabase/server";
import { cleanTitles } from "@/lib/work/resources";

const fail = (error: string) => ({ ok: false as const, error });

const page = (id: string) => `/tasks/projects/${id}/onboarding`;

export async function saveGuide(
  projectId: string,
  doc: string,
  seen: string | null,
): Promise<{ ok: true; data: string } | { ok: false; error: string }> {
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(projectId)) return fail("That project was not found.");
  let raw: unknown;
  try {
    raw = JSON.parse(doc);
  } catch {
    return fail("This could not be saved.");
  }
  const guide = checkDoc(raw);
  if (typeof guide === "string") return fail(guide);
  if (seen !== null && Number.isNaN(Date.parse(seen)))
    return fail("This could not be saved.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_work_onboarding_guide", {
    project: projectId,
    new_guide: guide,
    seen,
  });
  if (error)
    return fail(
      error.code === "42501"
        ? error.message
        : "Not saved. Check your internet.",
    );
  return data
    ? { ok: true, data: String(data) }
    : fail("Someone else changed this. Reload the page to see it.");
}

export async function saveOnboardingLinks(
  projectId: string,
  links: string,
  linkTitles: Record<string, string>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await mayChange("projects"))) return fail(VIEW_ONLY);
  if (!isUuid(projectId)) return fail("That project was not found.");
  const text = String(links ?? "");
  if (text.length > 20000) return fail("That is too many links.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_work_onboarding_links", {
    project: projectId,
    new_links: text,
    new_titles: cleanTitles(linkTitles, null, text),
  });
  if (error) return fail("The links could not be saved.");
  revalidatePath(page(projectId));
  return { ok: true };
}
