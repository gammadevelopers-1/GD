import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { BackLink } from "@/components/admin/back-link";
import { HowItWorks } from "@/components/admin/performance/parts";
import { PersonReport } from "@/components/admin/performance/person-report";
import { WeekNav } from "@/components/admin/performance/week-nav";
import { Face } from "@/components/admin/work/face";
import { requireTab } from "@/data/auth";
import { getPerformance, getReportTime } from "@/data/performance";
import { isUuid } from "@/lib/projects/validation";
import { canSee, seesTeam } from "@/lib/team/tabs";
import {
  readReportWeek,
  reportHref,
  reportWeeks,
} from "@/lib/work/report-week";
import { todayDay } from "@/lib/work/tasks";

export const metadata: Metadata = { title: "Performance" };

export default async function PersonPerformancePage({
  params,
  searchParams,
}: {
  params: Promise<{ personId: string }>;
  searchParams: Promise<{ week?: string }>;
}) {
  const viewer = await requireTab("performance");
  if (!seesTeam(viewer, "performance")) redirect("/performance");
  const { personId } = await params;
  if (!isUuid(personId)) notFound();
  const today = todayDay();
  const week =
    readReportWeek((await searchParams).week, today) ??
    reportWeeks(await getReportTime()).last;
  const [report] = await getPerformance(week, personId);
  if (!report) notFound();
  const { person } = report;

  return (
    <div className="mx-auto max-w-6xl">
      <BackLink href={reportHref(week)} className="mb-5">
        Performance
      </BackLink>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Face big name={person.name} photo={person.photo} className="size-10" />
        <h1 className="font-display min-w-0 flex-1 truncate text-2xl leading-8 font-semibold tracking-[-0.035em]">
          {person.name}
        </h1>
        <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:*:flex-1">
          <WeekNav week={week} today={today} personId={personId} />
          <HowItWorks />
        </div>
      </div>
      <PersonReport
        report={report}
        own={false}
        opensTasks={canSee(viewer, "projects")}
      />
    </div>
  );
}
