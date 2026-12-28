"use server";

import type { ActionResult } from "@/app/(admin)/tasks/actions";
import { mayChange, VIEW_ONLY } from "@/data/auth";
import {
  isPlanSpan,
  isStart,
  PLAN_NAME_MAX,
  PLAN_PRIORITIES,
  PLAN_TITLE_MAX,
  type PlanCard,
  type PlanPriority,
  type PlanSpan,
} from "@/lib/company/plan";
import { isUuid } from "@/lib/projects/validation";
import { createClient } from "@/lib/supabase/server";

const fail = (error: string) => ({ ok: false as const, error });

// These do not reload the page: the board already shows the change, and it asks
// for fresh data once every save is through.
async function start(card: Pick<PlanCard, "id">) {
  if (!(await mayChange("planning"))) return VIEW_ONLY;
  return isUuid(String(card.id)) ? null : "That card was not found.";
}

type Place = Pick<PlanCard, "span" | "week" | "position">;

function placeOf({ span, week, position }: Place) {
  if (!isPlanSpan(span)) return null;
  if (week !== null && !isStart(span, String(week))) return null;
  return Number.isFinite(position) ? { week, position } : null;
}

const isPriority = (value: unknown): value is PlanPriority =>
  PLAN_PRIORITIES.includes(value as PlanPriority);

export async function addPlanCard(card: PlanCard): Promise<ActionResult> {
  const problem = await start(card);
  if (problem) return fail(problem);
  const title = String(card.title ?? "").trim();
  const place = placeOf(card);
  if (!title || !place) return fail("Write something first.");
  if (title.length > PLAN_TITLE_MAX) return fail("That is too long.");
  const supabase = await createClient();
  const { error } = await supabase.from("app_plan_cards").insert({
    id: card.id,
    title,
    span: card.span,
    priority: isPriority(card.priority) ? card.priority : "",
    from_card:
      card.span === "day" && isUuid(card.from ?? "") ? card.from : null,
    ...place,
  });
  return error ? fail("The card was not added. Try again.") : { ok: true };
}

export async function movePlanCard(
  card: Place & Pick<PlanCard, "id">,
): Promise<ActionResult> {
  const problem = await start(card);
  if (problem) return fail(problem);
  const place = placeOf(card);
  if (!place) return fail("That place was not found.");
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

export async function setPlanPriority(
  id: string,
  priority: PlanPriority,
): Promise<ActionResult> {
  const problem = await start({ id });
  if (problem) return fail(problem);
  if (!isPriority(priority)) return fail("Pick a colour again.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_plan_cards")
    .update({ priority })
    .eq("id", id)
    .select("id");
  return error || !data.length
    ? fail("The colour was not saved. Try again.")
    : { ok: true };
}

// Empty takes the name off again.
export async function namePlan(
  span: PlanSpan,
  starts: string,
  name: string,
): Promise<ActionResult> {
  if (!(await mayChange("planning"))) return fail(VIEW_ONLY);
  if (span === "day" || !isPlanSpan(span) || !isStart(span, String(starts)))
    return fail("That place was not found.");
  const clean = String(name ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, PLAN_NAME_MAX);
  const supabase = await createClient();
  const table = supabase.from("app_plan_names");
  const { error } = await (clean
    ? table.upsert({ span, starts, name: clean })
    : table.delete().eq("span", span).eq("starts", starts));
  return error ? fail("The name was not saved. Try again.") : { ok: true };
}

export async function deletePlanCard(id: string): Promise<ActionResult> {
  const problem = await start({ id });
  if (problem) return fail(problem);
  const supabase = await createClient();
  const { error } = await supabase.from("app_plan_cards").delete().eq("id", id);
  return error ? fail("The card was not deleted. Try again.") : { ok: true };
}
