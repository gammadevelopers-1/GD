import { ChartNoAxesColumn, ChevronRight } from "lucide-react";

import { NEWS_BOX } from "@/components/admin/announcements/today";
import { HoverLink } from "@/components/admin/link-wait";
import { getNewReport } from "@/data/performance";
import { FOCUS_RING } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";
import { reportHref, weekDays } from "@/lib/work/report-week";
import { todayDay } from "@/lib/work/tasks";

// On the dashboard until the report is opened.
export async function ReportReady() {
  const report = await getNewReport();
  if (!report) return null;
  return (
    <HoverLink
      href={reportHref(report.week)}
      mark={false}
      className={cn(
        NEWS_BOX,
        "hover:bg-brand/20 flex items-center gap-3 py-3 text-sm leading-6 font-medium transition-colors duration-150",
        FOCUS_RING,
      )}
    >
      <ChartNoAxesColumn className="text-gd-green-ink size-4 shrink-0" />
      <span className="min-w-0 flex-1">
        {report.whole
          ? "The performance report of the team"
          : "Your performance report"}{" "}
        for {weekDays(report.week, todayDay())} is available.
      </span>
      <ChevronRight className="text-gd-green-ink size-4 shrink-0" />
    </HoverLink>
  );
}
