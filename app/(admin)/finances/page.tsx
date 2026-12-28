import { MoneyScreen } from "@/components/admin/company/money-screen";
import { PageSearch } from "@/components/admin/page-search";
import { requireTab } from "@/data/auth";
import { getCompanyTags, getMoney } from "@/data/company";
import { readDays } from "@/lib/company/days";
import { todayDay } from "@/lib/work/tasks";

export const metadata = { title: "Finances" };

export default async function FinancesPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; tag?: string }>;
}) {
  await requireTab("finances");
  const today = todayDay();
  const query = await searchParams;
  const range = readDays(query, today);
  const tags = await getCompanyTags();
  const tag = tags.all.find((name) => name === query.tag) ?? null;

  return (
    <div className="mx-auto max-w-6xl">
      <PageSearch label="Finances" placeholder="Search titles and tags" />
      <MoneyScreen
        {...await getMoney(range, tag)}
        range={range}
        tags={tags}
        tag={tag}
        today={today}
      />
    </div>
  );
}
