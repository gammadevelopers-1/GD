import type { Metadata } from "next";
import { FolderKanban } from "lucide-react";

import { WriteOnly } from "@/components/admin/can-change";
import { EmptyState } from "@/components/admin/empty-state";
import { PageSearch } from "@/components/admin/page-search";
import { PushPrompt } from "@/components/admin/push-prompt";
import { NewProjectInline } from "@/components/admin/work/new-project-inline";
import { ProjectList } from "@/components/admin/work/project-list";
import { requireTab } from "@/data/auth";
import { getTaskUnread } from "@/data/notifications";
import { getProjectCounts } from "@/data/work";

export const metadata: Metadata = { title: "Projects" };

export default async function WorkProjectsPage() {
  const viewer = await requireTab("projects");
  const { projects, loose } = await getProjectCounts(await getTaskUnread());

  return (
    <div className="space-y-5">
      <PageSearch label="Projects" placeholder="Project name" />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="font-display text-foreground text-2xl leading-8 font-semibold tracking-[-0.035em]">
          Projects
        </h1>
        <WriteOnly>
          <NewProjectInline />
        </WriteOnly>
      </div>

      <PushPrompt place="page" />

      {projects.length || loose.open + loose.done ? (
        <ProjectList
          projects={projects}
          loose={loose}
          canDelete={viewer.role === "owner"}
        />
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
