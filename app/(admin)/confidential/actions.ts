"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/app/(admin)/tasks/actions";
import { requireRole } from "@/data/auth";
import { isUuid } from "@/lib/projects/validation";
import { createClient } from "@/lib/supabase/server";

const fail = (error: string) => ({ ok: false as const, error });

export async function openConfidential(
  id: string,
): Promise<ActionResult<{ value: string }>> {
  await requireRole(["owner"]);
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
  input: { title: string; folder: string; value: string | null },
): Promise<ActionResult> {
  await requireRole(["owner"]);
  if (id !== null && !isUuid(id)) return fail("That was not found.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_confidential_save", {
    target: id,
    new_title: String(input?.title ?? ""),
    new_folder: String(input?.folder ?? ""),
    new_value: input?.value == null ? null : String(input.value),
  });
  if (error)
    return fail(
      error.code === "P0001" ? error.message : "That was not saved. Try again.",
    );
  revalidatePath("/confidential");
  return { ok: true };
}

export async function deleteConfidential(id: string): Promise<ActionResult> {
  await requireRole(["owner"]);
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
