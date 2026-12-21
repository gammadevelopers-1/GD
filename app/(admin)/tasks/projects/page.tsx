import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FolderKanban } from "lucide-react";

import { EmptyState } from "@/components/admin/empty-state";
import { NewProjectInline } from "@/components/admin/work/new-project-inline";
import { requireViewer } from "@/data/auth";
import { getProjectCounts } from "@/data/work";
import { PANEL } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Projects" };

export default async function WorkProjectsPage() {
  await requireViewer();
  const projects = await getProjectCounts();

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <Link
        href="/tasks"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-black/50 hover:text-black"
      >
        <ArrowLeft className="size-3.5" />
        Tasks
      </Link>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="font-display text-[2rem] leading-none font-semibold tracking-[-0.05em] text-[#14171a] sm:text-[2.5rem]">
          Projects
        </h1>
        <NewProjectInline />
      </div>

      {projects.length ? (
        <ul className={cn(PANEL, "overflow-hidden bg-white")}>
          {projects.map((project) => (
            <li
              key={project.id}
              className="border-b border-black/[0.05] last:border-0"
            >
              <Link
                href={`/tasks/projects/${project.id}`}
                className="flex items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-black/[0.025] sm:px-5"
              >
                <span className="truncate text-sm font-semibold text-[#14171a]">
                  {project.name}
                </span>
                <span className="shrink-0 text-xs text-black/50">
                  {project.open} open · {project.done} done
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={FolderKanban}
          title="No projects yet"
          description="Add one here, or straight from a task with New project."
        />
      )}
    </div>
  );
}
