"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/app/(admin)/tasks/actions";
import { requireTab } from "@/data/auth";
import { searchConfidential } from "@/data/office";
import { isUuid } from "@/lib/projects/validation";
import { createClient } from "@/lib/supabase/server";

const fail = (error: string) => ({ ok: false as const, error });

// P0001 is a message written for people.
const reason = (error: { code: string; message: string }, other: string) =>
  fail(error.code === "P0001" ? error.message : other);

export async function openConfidential(
  id: string,
): Promise<ActionResult<{ value: string }>> {
  await requireTab("confidential");
  if (!isUuid(id)) return fail("That was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_confidential_open", {
    target: id,
  });
  if (error || typeof data !== "string")
    return fail("That could not be opened. Try again.");
  return { ok: true, data: { value: data } };
}

// A null value keeps the saved one.
export async function saveConfidential(
  id: string | null,
  input: { title: string; tags: string[]; value: string | null },
): Promise<ActionResult> {
  await requireTab("confidential");
  if (id !== null && !isUuid(id)) return fail("That was not found.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_confidential_save", {
    target: id,
    new_title: String(input?.title ?? ""),
    new_tags: Array.isArray(input?.tags) ? input.tags.map(String) : [],
    new_value: input?.value == null ? null : String(input.value),
  });
  if (error) return reason(error, "That was not saved. Try again.");
  revalidatePath("/confidential");
  return { ok: true };
}

export async function deleteConfidential(id: string): Promise<ActionResult> {
  await requireTab("confidential");
  if (!isUuid(id)) return fail("That was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_confidential")
    .delete()
    .eq("id", id)
    .select("id");
  if (error || !data.length) return fail("That was not deleted. Try again.");
  revalidatePath("/confidential");
  return { ok: true };
}

// A null old name adds a new tag.
async function saveTag(old: string | null, name: string) {
  await requireTab("confidential");
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_confidential_tag_save", {
    old_name: old,
    new_name: String(name ?? ""),
  });
  if (error) return reason(error, "The tag was not saved. Try again.");
  revalidatePath("/confidential");
  return { ok: true as const };
}

export async function addConfidentialTag(name: string): Promise<ActionResult> {
  return saveTag(null, name);
}

export async function renameConfidentialTag(
  tag: string,
  name: string,
): Promise<ActionResult> {
  return saveTag(String(tag), name);
}

export async function deleteConfidentialTag(
  tag: string,
): Promise<ActionResult> {
  await requireTab("confidential");
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_confidential_tag_delete", {
    tag: String(tag),
  });
  if (error) return fail("The tag was not deleted. Try again.");
  revalidatePath("/confidential");
  return { ok: true };
}

// The ids of the items with these words in their value.
export async function findInValues(
  text: string,
): Promise<ActionResult<{ ids: string[] }>> {
  await requireTab("confidential");
  const query = String(text ?? "")
    .trim()
    .slice(0, 80);
  const found = await searchConfidential(query).catch(() => null);
  if (!found) return fail("Search did not work. Try again.");
  return {
    ok: true,
    data: { ids: found.flatMap((item) => (item.inValue ? [item.id] : [])) },
  };
}
