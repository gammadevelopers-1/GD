"use client";

import { useState } from "react";
import { FolderOpen, Pencil, Trash2 } from "lucide-react";

import { WriteOnly } from "@/components/admin/can-change";
import {
  DeleteProjectDialog,
  EditProjectDialog,
  ProjectResourcesDialog,
  type ProjectResources,
} from "@/components/admin/work/project-dialogs";
import { ProjectLogo } from "@/components/admin/work/project-logo";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { WorkProject } from "@/lib/work/tasks";

export function ProjectHeader({
  project: saved,
  taskCount,
  canDelete,
  resources,
}: {
  project: WorkProject;
  taskCount: number;
  canDelete: boolean;
  resources: ProjectResources;
}) {
  const [renamed, setRenamed] = useState<string | null>(null);
  const project = { ...saved, name: renamed ?? saved.name };
  const [open, setOpen] = useState<"edit" | "delete" | "resources" | null>(
    null,
  );
  const show = (name: typeof open) => (on: boolean) =>
    setOpen(on ? name : null);

  return (
    <div className="flex items-center gap-3">
      <ProjectLogo
        name={project.name}
        logo={project.logo}
        logoDark={project.logoDark}
        size="lg"
        className="max-sm:size-10"
      />
      <h1 className="font-display text-foreground line-clamp-2 min-w-0 flex-1 text-2xl leading-8 font-semibold tracking-[-0.035em] max-sm:text-xl max-sm:leading-7">
        {project.name}
      </h1>
      <div className="flex shrink-0 items-center gap-1">
        <WriteOnly>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Edit project"
                className="size-10 md:size-8"
                onClick={() => setOpen("edit")}
              >
                <Pencil />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Edit project</TooltipContent>
          </Tooltip>
        </WriteOnly>
        {canDelete ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Delete project"
                className="hover:bg-destructive/10 hover:text-destructive size-10 md:size-8"
                onClick={() => setOpen("delete")}
              >
                <Trash2 />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Delete project</TooltipContent>
          </Tooltip>
        ) : null}
        <Button
          type="button"
          variant="outline"
          aria-label="Resources"
          className="ml-1 h-10 md:h-8"
          onClick={() => setOpen("resources")}
        >
          <FolderOpen />
          <span className="max-sm:hidden">Resources</span>
        </Button>
      </div>

      <EditProjectDialog
        project={project}
        onName={setRenamed}
        open={open === "edit"}
        onOpenChange={show("edit")}
      />
      <DeleteProjectDialog
        project={project}
        taskCount={taskCount}
        open={open === "delete"}
        onOpenChange={show("delete")}
      />
      <ProjectResourcesDialog
        project={project}
        resources={resources}
        open={open === "resources"}
        onOpenChange={show("resources")}
      />
    </div>
  );
}
