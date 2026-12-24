"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";

import { AheadLink } from "@/components/admin/ahead";
import { WriteOnly } from "@/components/admin/can-change";
import { UnreadCount } from "@/components/admin/nav-count";
import { EditProjectDialog } from "@/components/admin/work/project-dialogs";
import { ProjectLogo } from "@/components/admin/work/project-logo";
import { Button } from "@/components/ui/button";
import { PANEL } from "@/lib/admin-ui";
import { useQuery } from "@/lib/hooks/use-search-scope";
import { cn } from "@/lib/utils";
import type { WorkProject } from "@/lib/work/tasks";

type Row = WorkProject & { open: number; done: number; unread: number };

export function ProjectList({ projects: saved }: { projects: Row[] }) {
  const [renamed, setRenamed] = useState<Record<string, string | null>>({});
  const projects = saved.map((item) => ({
    ...item,
    name: renamed[item.id] ?? item.name,
  }));
  const [editing, setEditing] = useState<string | null>(null);
  const words = useQuery().trim().toLowerCase();
  const shown = projects.filter(({ name }) =>
    name.toLowerCase().includes(words),
  );
  const project = projects.find((item) => item.id === editing);

  if (!shown.length)
    return (
      <p className="text-muted-foreground py-8 text-center text-sm">
        No projects match.
      </p>
    );

  return (
    <>
      <ul className={cn(PANEL, "overflow-hidden bg-white")}>
        {shown.map((item) => (
          <li
            key={item.id}
            className="flex items-center border-b border-black/[0.05] pr-2 transition-colors last:border-0 hover:bg-black/[0.025] sm:pr-3"
          >
            <AheadLink
              href={`/tasks/projects/${item.id}`}
              className="flex min-w-0 flex-1 items-center gap-3 py-3.5 pr-3 pl-4 sm:pl-5"
            >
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
              <span className="shrink-0 text-xs text-black/55 tabular-nums">
                {item.open} open · {item.done} done
              </span>
            </AheadLink>
            <WriteOnly>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title="Edit project"
                aria-label={`Edit ${item.name}`}
                className="text-black/55 max-md:size-10"
                onClick={() => setEditing(item.id)}
              >
                <Pencil />
              </Button>
            </WriteOnly>
          </li>
        ))}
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
    </>
  );
}
