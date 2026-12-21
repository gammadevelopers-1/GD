import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ProjectHeader } from "@/components/admin/work/project-header";
import { ProjectKeys } from "@/components/admin/work/project-keys";
import { StatusPill } from "@/components/admin/work/fields";
import { requireViewer } from "@/data/auth";
import {
  getProjectSecrets,
  getProjectTasks,
  getWorkProject,
} from "@/data/work";
import { PANEL } from "@/lib/admin-ui";
import { isUuid } from "@/lib/projects/validation";
import { cn } from "@/lib/utils";
import { dayLabel, taskCode, weekLabel } from "@/lib/work/tasks";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const project = isUuid(id) ? await getWorkProject(id) : null;
  return { title: project?.name ?? "Project" };
}

export default async function WorkProjectPage({ params }: Props) {
  const viewer = await requireViewer();
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const [project, secrets, tasks] = await Promise.all([
    getWorkProject(id),
    getProjectSecrets(id),
    getProjectTasks(id),
  ]);
  if (!project) notFound();

  const recent = tasks.slice(0, 15);

  return (
    <div className="mx-auto max-w-[1000px] space-y-6">
      <ProjectHeader
        key={project.name}
        id={project.id}
        name={project.name}
        taskCount={tasks.length}
        canDelete={viewer.role === "owner"}
      />

      <ProjectKeys projectId={project.id} secrets={secrets} />

      <section className={cn(PANEL, "overflow-hidden bg-white")}>
        <div className="flex items-center justify-between border-b border-black/[0.07] px-4 py-3 sm:px-5">
          <h2 className="text-sm font-semibold text-[#14171a]">Tasks</h2>
          <span className="text-xs text-black/45">
            {tasks.length === 1 ? "1 task" : `${tasks.length} tasks`}
          </span>
        </div>
        {recent.length ? (
          <ul>
            {recent.map((task) => (
              <li
                key={task.id}
                className="border-b border-black/[0.05] last:border-0"
              >
                <Link
                  href={`/tasks/${task.number}`}
                  className="grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 transition-colors hover:bg-black/[0.025] sm:grid-cols-[4rem_minmax(0,1fr)_8rem_6rem_7.5rem] sm:px-5"
                >
                  <span className="font-mono text-xs text-black/50">
                    {taskCode(task.number)}
                  </span>
                  <span className="truncate text-sm font-medium text-[#14171a]">
                    {task.title}
                  </span>
                  <span className="hidden truncate text-xs text-black/60 sm:block">
                    {task.personName ?? "—"}
                  </span>
                  <span className="hidden font-mono text-[11px] text-black/50 sm:block">
                    {weekLabel(task.date)}
                    <span className="sr-only"> {dayLabel(task.date)}</span>
                  </span>
                  <span className="justify-self-end">
                    <StatusPill status={task.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 py-8 text-center text-xs text-black/50">
            No tasks on this project yet.
          </p>
        )}
        {tasks.length > recent.length ? (
          <div className="border-t border-black/[0.07] px-5 py-2.5 text-right">
            <Link
              href={`/tasks?project=${project.id}&week=all`}
              className="text-xs font-medium text-black/55 hover:text-black"
            >
              See all {tasks.length} →
            </Link>
          </div>
        ) : null}
      </section>
    </div>
  );
}
