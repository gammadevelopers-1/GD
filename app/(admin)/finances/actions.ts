"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/app/(admin)/tasks/actions";
import { mayChange, VIEW_ONLY } from "@/data/auth";
import { keepTags } from "@/data/company-tags";
import {
  isCurrency,
  isMoneyKind,
  MONEY_MAX,
  NO_TAG,
  RATE_MAX,
  readAmount,
  type Currency,
  type MoneyKind,
} from "@/lib/company/money";
import { isUuid } from "@/lib/projects/validation";
import { createClient } from "@/lib/supabase/server";
import { todayDay } from "@/lib/work/tasks";

const fail = (error: string) => ({ ok: false as const, error });

export type MoneyInput = {
  kind: MoneyKind;
  title: string;
  amount: string;
  currency: Currency;
  day: string;
  tags: string[];
};

function read(input: MoneyInput) {
  const title = String(input.title ?? "").trim();
  const amount = readAmount(String(input.amount ?? ""));
  const day = String(input.day ?? "");
  if (!isMoneyKind(input.kind)) return "Pick income, expense or pending.";
  if (!isCurrency(input.currency)) return "Pick dollars or rupees.";
  if (amount === null) return "Write the amount as a number, like 1,50,000.";
  if (!title) return "Give it a title.";
  if (title.length > 200) return "That title is too long.";
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(day)) return "Pick a date.";
  if (input.kind !== "pending" && day > todayDay())
    return "That day has not come yet. Log it as pending instead.";
  return { kind: input.kind, title, amount, currency: input.currency, day };
}

export async function saveMoney(
  id: string | null,
  input: MoneyInput,
): Promise<ActionResult> {
  if (!(await mayChange("finances"))) return fail(VIEW_ONLY);
  if (id !== null && !isUuid(id)) return fail("That entry was not found.");
  const row = read(input);
  if (typeof row === "string") return fail(row);
  const tags = await keepTags(input.tags);
  if (!tags) return fail("The new tag was not saved. Try again.");
  if (!tags.length) return fail(NO_TAG);
  const supabase = await createClient();
  const table = supabase.from("app_money");
  const values = { ...row, tags };
  const { data, error } = await (
    id ? table.update(values).eq("id", id) : table.insert(values)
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

async function saveSettings(
  values: Record<string, number>,
): Promise<ActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_money_settings")
    .update(values)
    .eq("only_row", true)
    .select("rate");
  if (error || !data.length) return fail("It was not saved. Try again.");
  revalidatePath("/finances");
  return { ok: true };
}

// Rupees for one dollar.
export async function saveRate(text: string): Promise<ActionResult> {
  if (!(await mayChange("finances"))) return fail(VIEW_ONLY);
  const rate = readAmount(String(text ?? ""));
  if (rate === null || rate < 1 || rate > RATE_MAX)
    return fail("Write the rate as a number, like 265.");
  return saveSettings({ rate });
}

// What there was before the first entry.
export async function saveStartingAmount(
  input: Record<Currency, string>,
): Promise<ActionResult> {
  if (!(await mayChange("finances"))) return fail(VIEW_ONLY);
  const read = (text: unknown) => {
    const words = String(text ?? "").trim();
    if (!words || /^0+(\.0*)?$/.test(words)) return 0;
    return readAmount(words);
  };
  const usd = read(input.USD);
  const pkr = read(input.PKR);
  if (usd === null || pkr === null || usd + pkr > MONEY_MAX)
    return fail("Write the amounts as numbers, like 1,50,000.");
  return saveSettings({ start_usd: usd, start_pkr: pkr });
}
