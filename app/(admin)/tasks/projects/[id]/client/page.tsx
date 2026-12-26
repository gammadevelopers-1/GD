import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BackLink } from "@/components/admin/back-link";
import { WeekView } from "@/components/portal/work/week-view";
import { requireRole } from "@/data/auth";
import { getClientWork } from "@/data/project-clients";
import { isUuid } from "@/lib/projects/validation";
import { todayDay } from "@/lib/work/tasks";

export const metadata: Metadata = { title: "Client view" };

export default async function ClientViewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole(["owner"]);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { project, tasks } = await getClientWork(id);
  if (project?.id !== id) notFound();

  return (
    <div data-sales="page" className="mx-auto max-w-6xl">
      <BackLink href={`/tasks/projects/${id}`} className="mb-5">
        {project.name}, as the client sees it
      </BackLink>
      <WeekView tasks={tasks} today={todayDay()} />
    </div>
  );
}
