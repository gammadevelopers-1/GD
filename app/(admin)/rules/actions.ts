"use server";

import { requireRole } from "@/data/auth";
import { checkDocText } from "@/lib/sales/brief";
import { createClient } from "@/lib/supabase/server";

const fail = (error: string) => ({ ok: false as const, error });

export async function saveRules(
  doc: string,
  seen: string | null,
): Promise<{ ok: true; data: string } | { ok: false; error: string }> {
  await requireRole(["owner"]);
  const body = checkDocText(doc);
  if (typeof body === "string") return fail(body);
  if (seen !== null && Number.isNaN(Date.parse(seen)))
    return fail("This could not be saved.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_rule_book_save", {
    new_body: body,
    seen,
  });
  if (error) return fail("Not saved. Check your internet.");
  return data
    ? { ok: true, data: String(data) }
    : fail("Someone else changed this. Reload the page to see it.");
}
