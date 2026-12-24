import "server-only";

import type { CompanyDocument, PortfolioItem } from "@/lib/company/files";
import type { MoneyEntry, MoneyTotals } from "@/lib/company/money";
import type { PlanCard } from "@/lib/company/plan";
import { lastDay } from "@/lib/attendance/days";
import { createClient } from "@/lib/supabase/server";

type Row = Record<string, unknown>;

const text = (value: unknown) => String(value ?? "");
const size = (value: unknown) => (value === null ? null : Number(value));

function rowsOf(
  what: string,
  { data, error }: { data: unknown; error: { message: string } | null },
) {
  if (error) throw new Error(`${what} did not load: ${error.message}`);
  return (data ?? []) as Row[];
}

// The ideas and the weeks on the board.
export async function getPlanCards(weeks: string[]): Promise<PlanCard[]> {
  const supabase = await createClient();
  const rows = rowsOf(
    "Planning",
    await supabase
      .from("app_plan_cards")
      .select("id, title, week, position")
      .or(`week.is.null,week.in.(${weeks.join(",")})`)
      .order("position")
      .order("created_at"),
  );
  return rows.map((row) => ({
    id: text(row.id),
    title: text(row.title),
    week: row.week ? text(row.week) : null,
    position: Number(row.position),
  }));
}

const toEntry = (row: Row): MoneyEntry => ({
  id: text(row.id),
  kind: row.kind as MoneyEntry["kind"],
  title: text(row.title),
  amount: Number(row.amount),
  day: text(row.day),
});

export async function getMoney(month: string) {
  const supabase = await createClient();
  const columns = "id, kind, title, amount, day";
  const [totals, inMonth, pending] = await Promise.all([
    supabase.rpc("app_money_totals", { month: `${month}-01` }),
    supabase
      .from("app_money")
      .select(columns)
      .neq("kind", "pending")
      .gte("day", `${month}-01`)
      .lte("day", lastDay(month))
      .order("day", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("app_money")
      .select(columns)
      .eq("kind", "pending")
      .order("day")
      .order("created_at"),
  ]);
  const sums = rowsOf("Finances", totals)[0] ?? {};
  return {
    totals: {
      balance: Number(sums.balance ?? 0),
      pending: Number(sums.pending ?? 0),
      earned: Number(sums.earned ?? 0),
      spent: Number(sums.spent ?? 0),
    } satisfies MoneyTotals,
    entries: rowsOf("Finances", inMonth).map(toEntry),
    pending: rowsOf("Finances", pending).map(toEntry),
  };
}

export async function getPortfolio(): Promise<PortfolioItem[]> {
  const supabase = await createClient();
  const rows = rowsOf(
    "Portfolio",
    await supabase
      .from("app_portfolio")
      .select(
        "id, name, live_url, repo_url, notes, login_id, app_portfolio_shots(id, path, name, type, size, width, height, created_at)",
      )
      .order("name")
      .order("created_at", { referencedTable: "app_portfolio_shots" }),
  );
  return rows.map((row) => ({
    id: text(row.id),
    name: text(row.name),
    liveUrl: text(row.live_url),
    repoUrl: text(row.repo_url),
    notes: text(row.notes),
    hasLogin: Boolean(row.login_id),
    shots: ((row.app_portfolio_shots ?? []) as Row[]).map((shot) => ({
      id: text(shot.id),
      path: text(shot.path),
      name: text(shot.name),
      type: text(shot.type),
      size: Number(shot.size),
      width: size(shot.width),
      height: size(shot.height),
    })),
  }));
}

export async function getCompanyDocuments(): Promise<CompanyDocument[]> {
  const supabase = await createClient();
  const rows = rowsOf(
    "Documents",
    await supabase
      .from("app_company_documents")
      .select("id, title, tags, path, name, type, size, created_at")
      .order("created_at", { ascending: false }),
  );
  return rows.map((row) => ({
    id: text(row.id),
    title: text(row.title),
    tags: (row.tags ?? []) as string[],
    path: text(row.path),
    name: text(row.name),
    type: text(row.type),
    size: Number(row.size),
    width: null,
    height: null,
    createdAt: text(row.created_at),
  }));
}

export async function getCompanyTags(): Promise<string[]> {
  const supabase = await createClient();
  const rows = rowsOf(
    "Tags",
    await supabase.from("app_company_tags").select("name").order("created_at"),
  );
  return rows.map((row) => text(row.name));
}

const SEARCH_LIMIT = 6;

export async function searchCompany(
  query: string,
  { portfolio, documents }: { portfolio: boolean; documents: boolean },
) {
  const word = query.toLowerCase();
  const has = (...parts: string[]) =>
    parts.some((part) => part.toLowerCase().includes(word));
  const [items, files] = await Promise.all([
    portfolio ? getPortfolio() : [],
    documents ? getCompanyDocuments() : [],
  ]);
  return {
    portfolio: items
      .filter((item) => has(item.name, item.notes))
      .slice(0, SEARCH_LIMIT),
    documents: files
      .filter((file) => has(file.title, file.name, ...file.tags))
      .slice(0, SEARCH_LIMIT),
  };
}
