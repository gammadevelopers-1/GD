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
  const sprint =
    board.span === "day" ? startOf("week", board.columns[0]) : null;

  return (
    <div className="mx-auto max-w-6xl">
      <PageSearch label="Planning" placeholder="Search the board" />
      <PlanBoard
        key={`${board.span}-${board.columns[0]}`}
        {...board}
        {...await getPlan(board.span, board.columns, sprint)}
        sprint={sprint}
      />
    </div>
  );
}
