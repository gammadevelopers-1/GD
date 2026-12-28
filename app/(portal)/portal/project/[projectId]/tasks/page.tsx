import type { Metadata } from "next";

import { ClientTasks } from "@/components/portal/work/client-tasks";
import { openClientProject } from "@/data/client-portal";
import { todayDay } from "@/lib/work/tasks";

export const metadata: Metadata = { title: "Tasks" };

type Props = { params: Promise<{ projectId: string }> };

export default async function ClientTasksPage({ params }: Props) {
  const { work } = await openClientProject((await params).projectId);
  return (
    <div className="mx-auto max-w-6xl">
      <ClientTasks tasks={work.tasks} today={todayDay()} />
    </div>
  );
}
