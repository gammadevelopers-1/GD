"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { mayChange, requireTab, VIEW_ONLY } from "@/data/auth";
import type { HiringResult } from "@/data/hiring";
import {
  isStatus,
  parseCampaign,
  slugFor,
  type CampaignInput,
} from "@/lib/hiring/fields";
import { CV_BUCKET } from "@/lib/hiring/server";
import { isUuid } from "@/lib/projects/validation";
import { removeStoragePaths } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const fail = (message: string) => ({ ok: false as const, message });

async function mayEdit() {
  await requireTab("hiring");
  return mayChange("hiring");
}

function refresh(id?: string) {
  revalidatePath("/hiring");
  if (id) revalidatePath(`/hiring/${id}`);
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
  const { title, location, workType, about, question } = parsed.value;
  const fields = { title, location, work_type: workType, about, question };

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

export async function setApplicationStatus(
  id: string,
  status: string,
): Promise<HiringResult> {
  if (!(await mayEdit())) return fail(VIEW_ONLY);
  if (!isUuid(id) || !isStatus(status)) return fail("Pick a status.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_hiring_applications")
    .update({ status })
    .eq("id", id)
    .select("campaign_id");
  if (error || !data?.length) return fail("The status could not be saved.");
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
