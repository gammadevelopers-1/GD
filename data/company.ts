import "server-only";

import type { CompanyDocument, PortfolioItem } from "@/lib/company/files";
import { withFaces } from "@/data/faces";
import { toTaskFile } from "@/data/work";
import type {
  Currency,
  MoneyEntry,
  MoneyKind,
  MoneySum,
  MoneyTotals,
} from "@/lib/company/money";
import type { PlanCard, PlanName, PlanSpan } from "@/lib/company/plan";
import { tagsOf, type Tags } from "@/lib/company/tags";
import { createClient } from "@/lib/supabase/server";

type Row = Record<string, unknown>;

const text = (value: unknown) => String(value ?? "");

function rowsOf(
  what: string,
  { data, error }: { data: unknown; error: { message: string } | null },
) {
  if (error) throw new Error(`${what} did not load: ${error.message}`);
  return (data ?? []) as Row[];
}

// The ideas and the columns on the board, and what they are called. With the days
// also the cards of their weeks, and which of those are on a day already.
export async function getPlan(
  span: PlanSpan,
  columns: string[],
  weeks: string[],
): Promise<{
  cards: PlanCard[];
  placed: string[];
  names: PlanName[];
}> {
  const supabase = await createClient();
  const cards = () =>
    supabase
      .from("app_plan_cards")
      .select("id, title, span, week, position, priority, from_card")
      .order("position")
      .order("created_at");
  const days = weeks.length > 0;
  const [mine, week, placed, names] = await Promise.all([
    cards()
      .eq("span", span)
      .or(`week.is.null,week.in.(${columns.join(",")})`),
    days ? cards().eq("span", "week").in("week", weeks) : null,
    days
      ? supabase
          .from("app_plan_cards")
          .select("from_card")
          .not("from_card", "is", null)
          .or(`week.lt.${columns[0]},week.gt.${columns[columns.length - 1]}`)
      : null,
    supabase
      .from("app_plan_names")
      .select("starts, name")
      .eq("span", days ? "week" : span)
      .in("starts", days ? weeks : columns),
  ]);
  const toCard = (row: Row): PlanCard => ({
    id: text(row.id),
    title: text(row.title),
    span: row.span as PlanSpan,
    week: row.week ? text(row.week) : null,
    position: Number(row.position),
    priority: row.priority as PlanCard["priority"],
    from: row.from_card ? text(row.from_card) : null,
  });
  return {
    cards: [mine, ...(week ? [week] : [])].flatMap((part) =>
      rowsOf("Planning", part).map(toCard),
    ),
    placed: placed
      ? rowsOf("Planning", placed).map((row) => text(row.from_card))
      : [],
    names: rowsOf("Planning", names).map((row) => ({
      starts: text(row.starts),
      name: text(row.name),
    })),
  };
}

// The API gives 1000 rows at most.
export const MONEY_ROWS = 1000;

const toEntry = (row: Row): MoneyEntry => ({
  id: text(row.id),
  kind: row.kind as MoneyEntry["kind"],
  title: text(row.title),
  amount: Number(row.amount),
  currency: row.currency as MoneyEntry["currency"],
  day: text(row.day),
  tags: (row.tags ?? []) as string[],
});

export async function getMoney(
  range: { from: string; to: string } | null,
  tag: string | null,
) {
  const supabase = await createClient();
  const list = () => {
    const query = supabase
      .from("app_money")
      .select("id, kind, title, amount, currency, day, tags");
    return tag ? query.contains("tags", [tag]) : query;
  };
  const sums = (of: string | null) =>
    supabase.rpc("app_money_sums", {
      first_day: range?.from ?? null,
      last_day: range?.to ?? null,
      tag: of,
    });
  const done = list().neq("kind", "pending");
  const [all, tagged, settings, entries, pending] = await Promise.all([
    sums(null),
    tag ? sums(tag) : null,
    supabase
      .from("app_money_settings")
      .select("rate, start_pkr, start_usd")
      .single(),
    (range ? done.gte("day", range.from).lte("day", range.to) : done)
      .order("day", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(MONEY_ROWS),
    list().eq("kind", "pending").order("day").order("created_at"),
  ]);
  if (settings.error) throw new Error("Finances could not be loaded.");
  const { rate, start_pkr, start_usd } = settings.data;

  const everything = rowsOf("Finances", all);
  const shown = tagged ? rowsOf("Finances", tagged) : everything;
  const add = (
    rows: Row[],
    kind: MoneyKind,
    inRange: boolean,
    start: MoneySum = { PKR: 0, USD: 0 },
  ) =>
    rows
      .filter((row) => row.kind === kind && (!inRange || row.in_range))
      .reduce<MoneySum>((sum, row) => {
        const currency = row.currency as Currency;
        return { ...sum, [currency]: sum[currency] + Number(row.total) };
      }, start);
  return {
    totals: {
      start: { PKR: Number(start_pkr), USD: Number(start_usd) },
      income: add(everything, "income", false),
      expense: add(everything, "expense", false),
      pending: add(shown, "pending", false),
      earned: add(shown, "income", true),
      spent: add(shown, "expense", true),
    } satisfies MoneyTotals,
    rate: Number(rate),
    entries: rowsOf("Finances", entries).map(toEntry),
    pending: rowsOf("Finances", pending).map(toEntry),
  };
}

const PORTFOLIO_FILES =
  "id, path, name, type, size, width, height, added_by, added_by_name, created_at";

export async function getPortfolio(id?: string): Promise<PortfolioItem[]> {
  const supabase = await createClient();
  const query = supabase
    .from("app_portfolio")
    .select(
      `id, name, live_url, repo_url, notes, login_id, links, link_titles, app_portfolio_shots(${PORTFOLIO_FILES})`,
    );
  const rows = rowsOf(
    "Portfolio",
    await (id ? query.eq("id", id) : query)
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
    links: text(row.links),
    linkTitles: (row.link_titles ?? {}) as Record<string, string>,
    files: ((row.app_portfolio_shots ?? []) as Row[]).map(toTaskFile),
  }));
}

export async function getPortfolioFiles(id: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_portfolio_shots")
    .select(PORTFOLIO_FILES)
    .eq("item_id", id)
    .order("created_at");
  return withFaces(((data ?? []) as Row[]).map(toTaskFile));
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

// Every project is a tag by its name. "own" are the ones people made themselves.
export async function getProjectTags(): Promise<string[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("app_project_tags");
  return (data ?? []) as string[];
}

export async function getCompanyTags(): Promise<Tags> {
  const supabase = await createClient();
  const [projects, saved] = await Promise.all([
    getProjectTags(),
    supabase.from("app_company_tags").select("name").order("created_at"),
  ]);
  return tagsOf(
    projects,
    rowsOf("Tags", saved).map((row) => text(row.name)),
  );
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
      .filter((item) =>
        has(item.name, item.notes, ...Object.values(item.linkTitles)),
      )
      .slice(0, SEARCH_LIMIT),
    documents: files
      .filter((file) => has(file.title, file.name, ...file.tags))
      .slice(0, SEARCH_LIMIT),
  };
}
