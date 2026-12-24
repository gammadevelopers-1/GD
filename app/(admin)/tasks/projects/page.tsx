import type { Metadata } from "next";
import Link from "next/link";
import { FolderKanban, ListChecks } from "lucide-react";

import { WriteOnly } from "@/components/admin/can-change";
import { EmptyState } from "@/components/admin/empty-state";
import { NewProjectInline } from "@/components/admin/work/new-project-inline";
import { ProjectLogoPicker } from "@/components/admin/work/project-logo";
import { requireTab } from "@/data/auth";
import { getProjectCounts } from "@/data/work";
import { BUTTON_SECONDARY, PANEL } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Projects" };

export default async function WorkProjectsPage() {
  await requireTab("projects");
  const projects = await getProjectCounts();

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="font-display text-foreground text-2xl leading-8 font-semibold tracking-[-0.035em]">
          Projects
        </h1>
        <div className="flex gap-2">
          <Link href="/tasks" className={cn(BUTTON_SECONDARY, "h-10 md:h-8")}>
            <ListChecks className="size-4" />
            All tasks
          </Link>
          <WriteOnly>
            <NewProjectInline />
          </WriteOnly>
        </div>
      </div>

      {projects.length ? (
        <ul className={cn(PANEL, "overflow-hidden bg-white")}>
          {projects.map((project) => (
            <li
              key={project.id}
              className="flex items-center gap-3 border-b border-black/[0.05] pl-4 transition-colors last:border-0 hover:bg-black/[0.025] sm:pl-5"
            >
              <ProjectLogoPicker
                projectId={project.id}
                name={project.name}
                logo={project.logo ?? null}
                logoDark={project.logoDark ?? null}
              />
              <Link
                href={`/tasks/projects/${project.id}`}
                className="flex min-w-0 flex-1 items-center justify-between gap-4 py-3.5 pr-4 sm:pr-5"
              >
                <span className="text-foreground truncate text-sm font-semibold">
                  {project.name}
                </span>
                <span className="shrink-0 text-xs text-black/55">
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
