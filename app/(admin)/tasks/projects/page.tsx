import type { Metadata } from "next";
import { FolderKanban, ListChecks } from "lucide-react";

import { AheadLink } from "@/components/admin/ahead";
import { WriteOnly } from "@/components/admin/can-change";
import { EmptyState } from "@/components/admin/empty-state";
import { PageSearch } from "@/components/admin/page-search";
import { NewProjectInline } from "@/components/admin/work/new-project-inline";
import { ProjectList } from "@/components/admin/work/project-list";
import { requireTab } from "@/data/auth";
import { getProjectCounts } from "@/data/work";
import { BUTTON_SECONDARY } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Projects" };

export default async function WorkProjectsPage() {
  await requireTab("projects");
  const projects = await getProjectCounts();

  return (
    <div className="space-y-5">
      <PageSearch label="Projects" placeholder="Project name" />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="font-display text-foreground text-2xl leading-8 font-semibold tracking-[-0.035em]">
          Projects
        </h1>
        <div className="flex gap-2">
          <AheadLink
            href="/tasks"
            className={cn(BUTTON_SECONDARY, "h-10 md:h-8")}
          >
            <ListChecks className="size-4" />
            All tasks
          </AheadLink>
          <WriteOnly>
            <NewProjectInline />
          </WriteOnly>
        </div>
      </div>

      {projects.length ? (
        <ProjectList projects={projects} />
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
