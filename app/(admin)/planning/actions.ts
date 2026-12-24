"use server";

import type { ActionResult } from "@/app/(admin)/tasks/actions";
import { mayChange, VIEW_ONLY } from "@/data/auth";
import { isMonday, PLAN_TITLE_MAX, type PlanCard } from "@/lib/company/plan";
import { isUuid } from "@/lib/projects/validation";
import { createClient } from "@/lib/supabase/server";

const fail = (error: string) => ({ ok: false as const, error });

// These do not reload the page: the board already shows the change, and it asks
// for fresh data once every save is through.
async function start(card: Pick<PlanCard, "id">) {
  if (!(await mayChange("planning"))) return VIEW_ONLY;
  return isUuid(String(card.id)) ? null : "That card was not found.";
}

function placeOf({ week, position }: Pick<PlanCard, "week" | "position">) {
  if (week !== null && !isMonday(String(week))) return null;
  return Number.isFinite(position) ? { week, position } : null;
}

export async function addPlanCard(card: PlanCard): Promise<ActionResult> {
  const problem = await start(card);
  if (problem) return fail(problem);
  const title = String(card.title ?? "").trim();
  const place = placeOf(card);
  if (!title || !place) return fail("Write something first.");
  if (title.length > PLAN_TITLE_MAX) return fail("That is too long.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("app_plan_cards")
    .insert({ id: card.id, title, ...place });
  return error ? fail("The card was not added. Try again.") : { ok: true };
}

export async function movePlanCard(
  card: Pick<PlanCard, "id" | "week" | "position">,
): Promise<ActionResult> {
  const problem = await start(card);
  if (problem) return fail(problem);
  const place = placeOf(card);
  if (!place) return fail("That week was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_plan_cards")
    .update(place)
    .eq("id", card.id)
    .select("id");
  return error || !data.length
    ? fail("The card was not moved. Try again.")
    : { ok: true };
}

export async function renamePlanCard(
  id: string,
  text: string,
): Promise<ActionResult> {
  const problem = await start({ id });
  if (problem) return fail(problem);
  const title = String(text ?? "").trim();
  if (!title) return fail("Write something first.");
  if (title.length > PLAN_TITLE_MAX) return fail("That is too long.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_plan_cards")
    .update({ title })
    .eq("id", id)
    .select("id");
  return error || !data.length
    ? fail("The card was not saved. Try again.")
    : { ok: true };
}

export async function deletePlanCard(id: string): Promise<ActionResult> {
  const problem = await start({ id });
  if (problem) return fail(problem);
  const supabase = await createClient();
  const { error } = await supabase.from("app_plan_cards").delete().eq("id", id);
  return error ? fail("The card was not deleted. Try again.") : { ok: true };
}
