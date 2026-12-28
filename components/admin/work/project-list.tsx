"use client";

import { useState } from "react";
import { Folder, Pencil, Trash2 } from "lucide-react";

import { AheadLink } from "@/components/admin/ahead";
import { WriteOnly } from "@/components/admin/can-change";
import { UnreadCount } from "@/components/admin/nav-count";
import {
  DeleteProjectDialog,
  EditProjectDialog,
} from "@/components/admin/work/project-dialogs";
import { ProjectLogo } from "@/components/admin/work/project-logo";
import { Button } from "@/components/ui/button";
import { PANEL } from "@/lib/admin-ui";
import { useQuery } from "@/lib/hooks/use-search-scope";
import { cn } from "@/lib/utils";
import type { WorkProject } from "@/lib/work/tasks";

const ROW =
  "flex items-center gap-1.5 border-b border-black/[0.05] pr-3 transition-colors last:border-0 hover:bg-black/[0.025] sm:pr-4";
const LINK =
  "flex min-w-0 flex-1 items-center gap-3 py-3.5 pr-2 pl-4 sm:pr-3 sm:pl-5";

type Counts = { open: number; done: number; unread: number };
type Row = WorkProject & Counts;

export function ProjectList({
  projects: saved,
  loose,
  canDelete,
}: {
  projects: Row[];
  // The tasks without a project.
  loose: Counts;
  canDelete: boolean;
}) {
  const [renamed, setRenamed] = useState<Record<string, string | null>>({});
  const projects = saved.map((item) => ({
    ...item,
    name: renamed[item.id] ?? item.name,
  }));
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const words = useQuery().trim().toLowerCase();
  const shown = projects.filter(({ name }) =>
    name.toLowerCase().includes(words),
  );
  const project = projects.find((item) => item.id === editing);
  const target = projects.find((item) => item.id === removing);
  const showLoose = loose.open + loose.done > 0 && !words;

  if (!shown.length && !showLoose)
    return (
      <p className="text-muted-foreground py-8 text-center text-sm">
        No projects match.
      </p>
    );

  return (
    <>
      <ul className={cn(PANEL, "overflow-hidden bg-white")}>
        {shown.map((item) => (
          <li key={item.id} className={ROW}>
            <AheadLink href={`/tasks/projects/${item.id}`} className={LINK}>
              <ProjectLogo
                name={item.name}
                logo={item.logo}
                logoDark={item.logoDark}
                size="md"
              />
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <span className="text-foreground truncate text-sm font-semibold">
                  {item.name}
                </span>
                <UnreadCount count={item.unread} className="shrink-0" />
              </span>
              <OpenDone {...item} />
            </AheadLink>
            <WriteOnly>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                title="Edit project"
                aria-label={`Edit ${item.name}`}
                className="text-black/55 max-md:size-10"
                onClick={() => setEditing(item.id)}
              >
                <Pencil />
              </Button>
            </WriteOnly>
            {canDelete ? (
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                title="Delete project"
                aria-label={`Delete ${item.name}`}
                className="hover:bg-destructive/10 hover:text-destructive text-black/55 max-md:size-10"
                onClick={() => setRemoving(item.id)}
              >
                <Trash2 />
              </Button>
            ) : null}
          </li>
        ))}
        {showLoose ? (
          <li className={ROW}>
            <AheadLink href="/tasks" className={LINK}>
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-black/[0.05] text-black/55">
                <Folder className="size-4" />
              </span>
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <span className="text-foreground truncate text-sm font-semibold">
                  No project
                </span>
                <UnreadCount count={loose.unread} className="shrink-0" />
              </span>
              <OpenDone {...loose} />
            </AheadLink>
          </li>
        ) : null}
      </ul>
      {project ? (
        <EditProjectDialog
          project={project}
          onName={(name) =>
            setRenamed((names) => ({ ...names, [project.id]: name }))
          }
          open
          onOpenChange={() => setEditing(null)}
        />
      ) : null}
      {target ? (
        <DeleteProjectDialog
          project={target}
          taskCount={target.open + target.done}
          open
          onOpenChange={() => setRemoving(null)}
        />
      ) : null}
    </>
  );
}

function OpenDone({ open, done }: { open: number; done: number }) {
  return (
    <span className="shrink-0 text-xs text-black/55 tabular-nums">
      {open} open · {done} done
    </span>
  );
}
