"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/app/(admin)/tasks/actions";
import { mayChange, VIEW_ONLY } from "@/data/auth";
import { isMoneyKind, readAmount, type MoneyKind } from "@/lib/company/money";
import { isUuid } from "@/lib/projects/validation";
import { createClient } from "@/lib/supabase/server";
import { todayDay } from "@/lib/work/tasks";

const fail = (error: string) => ({ ok: false as const, error });

export type MoneyInput = {
  kind: MoneyKind;
  title: string;
  amount: string;
  day: string;
};

function read(input: MoneyInput) {
  const title = String(input.title ?? "").trim();
  const amount = readAmount(String(input.amount ?? ""));
  const day = String(input.day ?? "");
  if (!isMoneyKind(input.kind)) return "Pick income, expense or pending.";
  if (amount === null) return "Write the amount in whole rupees, like 150000.";
  if (!title) return "Give it a title.";
  if (title.length > 200) return "That title is too long.";
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(day)) return "Pick a date.";
  if (input.kind !== "pending" && day > todayDay())
    return "That day has not come yet. Log it as pending instead.";
  return { kind: input.kind, title, amount, day };
}

export async function saveMoney(
  id: string | null,
  input: MoneyInput,
): Promise<ActionResult> {
  if (!(await mayChange("finances"))) return fail(VIEW_ONLY);
  if (id !== null && !isUuid(id)) return fail("That entry was not found.");
  const row = read(input);
  if (typeof row === "string") return fail(row);
  const supabase = await createClient();
  const table = supabase.from("app_money");
  const { data, error } = await (
    id ? table.update(row).eq("id", id) : table.insert(row)
  ).select("id");
  if (error || !data.length) return fail("It was not saved. Try again.");
  revalidatePath("/finances");
  return { ok: true };
}

// Pending money that arrived counts as income from today.
export async function receiveMoney(id: string): Promise<ActionResult> {
  if (!(await mayChange("finances"))) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That entry was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_money")
    .update({ kind: "income", day: todayDay() })
    .eq("id", id)
    .eq("kind", "pending")
    .select("id");
  if (error || !data.length) return fail("It was not saved. Try again.");
  revalidatePath("/finances");
  return { ok: true };
}

export async function deleteMoney(id: string): Promise<ActionResult> {
  if (!(await mayChange("finances"))) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That entry was not found.");
  const supabase = await createClient();
  const { error } = await supabase.from("app_money").delete().eq("id", id);
  if (error) return fail("It was not deleted. Try again.");
  revalidatePath("/finances");
  return { ok: true };
}
