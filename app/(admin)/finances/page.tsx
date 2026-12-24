import { MoneyScreen } from "@/components/admin/company/money-screen";
import { MonthNav } from "@/components/admin/attendance/month-nav";
import { PageSearch } from "@/components/admin/page-search";
import { requireTab } from "@/data/auth";
import { getMoney } from "@/data/company";
import { readMonth } from "@/lib/attendance/days";
import { todayDay } from "@/lib/work/tasks";

export const metadata = { title: "Finances" };

export default async function FinancesPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  await requireTab("finances");
  const today = todayDay();
  const month = readMonth((await searchParams).month, today);

  return (
    <div className="mx-auto max-w-6xl">
      <PageSearch label="Finances" placeholder="Search titles" />
      <MoneyScreen
        {...await getMoney(month)}
        today={today}
        monthNav={<MonthNav path="/finances" month={month} today={today} />}
      />
    </div>
  );
}
