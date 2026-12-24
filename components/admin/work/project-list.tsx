"use client";

import Link from "next/link";
import { useState } from "react";
import { Pencil } from "lucide-react";

import { WriteOnly } from "@/components/admin/can-change";
import { EditProjectDialog } from "@/components/admin/work/project-dialogs";
import { ProjectLogo } from "@/components/admin/work/project-logo";
import { Button } from "@/components/ui/button";
import { PANEL } from "@/lib/admin-ui";
import { useQuery } from "@/lib/hooks/use-search-scope";
import { cn } from "@/lib/utils";
import type { WorkProject } from "@/lib/work/tasks";

type Row = WorkProject & { open: number; done: number };

export function ProjectList({ projects }: { projects: Row[] }) {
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
            <Link
              href={`/tasks/projects/${item.id}`}
              className="flex min-w-0 flex-1 items-center gap-3 py-3.5 pr-3 pl-4 sm:pl-5"
            >
              <ProjectLogo
                name={item.name}
                logo={item.logo}
                logoDark={item.logoDark}
                size="md"
              />
              <span className="text-foreground min-w-0 flex-1 truncate text-sm font-semibold">
                {item.name}
              </span>
              <span className="shrink-0 text-xs text-black/55 tabular-nums">
                {item.open} open · {item.done} done
              </span>
            </Link>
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
          open
          onOpenChange={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}
