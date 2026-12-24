import { formatMoney } from "@/lib/projects/format";

export const MONEY_KINDS = ["income", "expense", "pending"] as const;
export type MoneyKind = (typeof MONEY_KINDS)[number];

export const MONEY_LABEL: Record<MoneyKind, string> = {
  income: "Income",
  expense: "Expense",
  pending: "Pending",
};

export type MoneyEntry = {
  id: string;
  kind: MoneyKind;
  title: string;
  amount: number;
  day: string;
};

export type MoneyTotals = {
  balance: number;
  pending: number;
  earned: number;
  spent: number;
};

export const MONEY_MAX = 1_000_000_000_000;

export const rupees = (amount: number) => formatMoney(amount, "PKR");

export const isMoneyKind = (value: unknown): value is MoneyKind =>
  MONEY_KINDS.includes(value as MoneyKind);

// "10,00,000", "1 000 000" and "Rs 1000000" all work.
export function readAmount(value: string) {
  const digits = value.replace(/^\s*(rs\.?|pkr)/i, "").replace(/[,\s]/g, "");
  const amount = /^\d+$/.test(digits) ? Number(digits) : NaN;
  return amount >= 1 && amount <= MONEY_MAX ? amount : null;
}
