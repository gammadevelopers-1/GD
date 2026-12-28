import { formatMoney } from "@/lib/projects/format";

export const CURRENCIES = ["USD", "PKR"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const CURRENCY_LABEL: Record<Currency, string> = {
  USD: "Dollars ($)",
  PKR: "Rupees (PKR)",
};

export const isCurrency = (value: unknown): value is Currency =>
  CURRENCIES.includes(value as Currency);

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
  currency: Currency;
  day: string;
  tags: string[];
};

export type MoneySum = Record<Currency, number>;

export type MoneyTotals = {
  // What there was before the first entry.
  start: MoneySum;
  // Everything so far.
  income: MoneySum;
  expense: MoneySum;
  pending: MoneySum;
  // In the picked days.
  earned: MoneySum;
  spent: MoneySum;
};

export const RATE_MAX = 100_000;

export const inCurrency = (
  amount: number,
  from: Currency,
  to: Currency,
  rate: number,
) => {
  if (from === to) return amount;
  return to === "PKR"
    ? Math.round(amount * rate)
    : Math.round((amount / rate) * 100) / 100;
};

// Both currencies together, in the one that is picked.
export const sumIn = (sum: MoneySum, to: Currency, rate: number) =>
  inCurrency(sum.USD, "USD", to, rate) + inCurrency(sum.PKR, "PKR", to, rate);

export const MONEY_MAX = 1_000_000_000_000;

export { formatMoney };

export const isMoneyKind = (value: unknown): value is MoneyKind =>
  MONEY_KINDS.includes(value as MoneyKind);

// "10,00,000", "$1200.50" and "Rs 1000000" all work.
export function readAmount(value: string) {
  const digits = value
    .replace(/^\s*(rs\.?|pkr|usd|\$)/i, "")
    .replace(/[,\s]/g, "");
  const amount = /^\d+(\.\d{0,2})?$/.test(digits) ? Number(digits) : NaN;
  return amount > 0 && amount <= MONEY_MAX ? amount : null;
}

const grouped = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

// Puts the commas in while someone types: 500000 becomes 5,00,000.
export function typedAmount(value: string) {
  const clean = value.replace(/[^\d.]/g, "");
  const [whole, ...rest] = clean.split(".");
  const digits = whole.replace(/^0+(?=\d)/, "").slice(0, 13);
  const start = digits ? grouped.format(Number(digits)) : "";
  return rest.length ? `${start || "0"}.${rest.join("").slice(0, 2)}` : start;
}

// Without a tag nobody knows what the money was for.
export const NO_TAG = "Pick a tag, like Salaries or Operations.";
