"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/app/(admin)/tasks/actions";
import { mayChange, VIEW_ONLY } from "@/data/auth";
import { keepTags } from "@/data/company-tags";
import { cleanTag } from "@/lib/company/tags";
import { createClient } from "@/lib/supabase/server";

const fail = (error: string) => ({ ok: false as const, error });

const mayTag = async () =>
  (await mayChange("documents")) || (await mayChange("finances"));

function refresh() {
  revalidatePath("/documents");
  revalidatePath("/finances");
}

export async function addCompanyTag(tag: string): Promise<ActionResult> {
  if (!(await mayTag())) return fail(VIEW_ONLY);
  if (!cleanTag(tag)) return fail("Write the tag first.");
  if (!(await keepTags([tag])))
    return fail("The tag was not saved. Try again.");
  refresh();
  return { ok: true };
}

export async function deleteCompanyTag(tag: string): Promise<ActionResult> {
  if (!(await mayTag())) return fail(VIEW_ONLY);
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_company_tag_delete", {
    tag: String(tag),
  });
  if (error) return fail("The tag was not deleted. Try again.");
  refresh();
  return { ok: true };
}
