import { PlanBoard } from "@/components/admin/company/plan-board";
import { PageSearch } from "@/components/admin/page-search";
import { requireTab } from "@/data/auth";
import { getPlan } from "@/data/company";
import { readBoard, startOf, type PlanQuery } from "@/lib/company/plan";
import { todayDay } from "@/lib/work/tasks";

export const metadata = { title: "Planning" };

export default async function PlanningPage({
  searchParams,
}: {
  searchParams: Promise<PlanQuery>;
}) {
  await requireTab("planning");
  const board = readBoard(await searchParams, todayDay());
  const weeks =
    board.span === "day"
      ? board.columns.filter((day) => startOf("week", day) === day)
      : [];

  return (
    <div className="mx-auto max-w-6xl">
      <PageSearch label="Planning" placeholder="Search the board" />
      <PlanBoard
        key={`${board.span}-${board.first}`}
        {...board}
        {...await getPlan(board.span, board.columns, weeks)}
      />
    </div>
  );
}
