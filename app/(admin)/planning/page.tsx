import { PlanBoard } from "@/components/admin/company/plan-board";
import { PageSearch } from "@/components/admin/page-search";
import { requireTab } from "@/data/auth";
import { getPlanCards } from "@/data/company";
import { boardWeeks, mondayOf, readWeek } from "@/lib/company/plan";
import { todayDay } from "@/lib/work/tasks";

export const metadata = { title: "Planning" };

export default async function PlanningPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string }>;
}) {
  await requireTab("planning");
  const today = todayDay();
  const weeks = boardWeeks(readWeek((await searchParams).week, today));

  return (
    <div className="mx-auto max-w-6xl">
      <PageSearch label="Planning" placeholder="Search the board" />
      <PlanBoard
        key={weeks[0]}
        cards={await getPlanCards(weeks)}
        weeks={weeks}
        thisWeek={mondayOf(today)}
      />
    </div>
  );
}
