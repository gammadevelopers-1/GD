"use client";

import { useState } from "react";
import { ChevronDown, Pin } from "lucide-react";
import { toast } from "sonner";

import { pinProject } from "@/app/(admin)/tasks/actions";
import { AheadLink } from "@/components/admin/ahead";
import { UnreadCount } from "@/components/admin/nav-count";
import { ProjectLogo } from "@/components/admin/work/project-logo";
import {
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useProjectHere } from "@/lib/hooks/use-project-here";
import { cn } from "@/lib/utils";
import type { NavProject } from "@/lib/work/project-nav";
import { sortForNav } from "@/lib/work/project-nav";

const ROW =
  "h-8 gap-2 rounded-lg px-2 text-[13px]! transition-colors duration-150 max-md:h-11 max-md:text-sm! data-active:bg-gd-green/14 data-active:text-gd-green-ink data-active:hover:bg-gd-green/20 data-active:hover:text-gd-green-ink";

export function ProjectNav({ projects: saved }: { projects: NavProject[] }) {
  const { setOpenMobile } = useSidebar();
  const here = useProjectHere();
  const [all, setAll] = useState(false);
  // A pin shows at once, before the server has answered.
  const [pins, setPins] = useState<Record<string, string | null>>({});
  const { first, rest } = sortForNav(
    saved.map((project) => ({
      ...project,
      pinnedAt: project.id in pins ? pins[project.id] : project.pinnedAt,
    })),
  );
  const shown = all ? [...first, ...rest] : first;
  const hidden = rest.reduce((sum, project) => sum + project.unread, 0);

  async function pin(project: NavProject) {
    const next = project.pinnedAt ? null : new Date().toISOString();
    setPins((list) => ({ ...list, [project.id]: next }));
    const result = await pinProject(project.id, Boolean(next)).catch(
      () => null,
    );
    if (result?.ok) return;
    setPins((list) => ({ ...list, [project.id]: project.pinnedAt }));
    toast.error(result?.error ?? "Could not save the pin. Try again.");
  }

  if (!saved.length) return null;

  return (
    <SidebarMenuSub className="mr-0 gap-0.5 pr-0 pl-1.5">
      {shown.map((project) => (
        <SidebarMenuSubItem key={project.id}>
          <SidebarMenuSubButton
            asChild
            isActive={here === project.id}
            className={cn(ROW, "pr-9 max-md:pr-12")}
          >
            <AheadLink
              href={`/tasks/projects/${project.id}`}
              title={project.name}
              onClick={() => setOpenMobile(false)}
            >
              <ProjectLogo
                name={project.name}
                logo={project.logo}
                logoDark={project.logoDark}
              />
              <span className="min-w-0 flex-1 truncate">{project.name}</span>
              <UnreadCount count={project.unread} className="shrink-0" />
            </AheadLink>
          </SidebarMenuSubButton>
          <button
            type="button"
            aria-pressed={Boolean(project.pinnedAt)}
            aria-label={`${project.pinnedAt ? "Unpin" : "Pin"} ${project.name}`}
            title={project.pinnedAt ? "Unpin" : "Pin"}
            onClick={() => void pin(project)}
            className={cn(
              "text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-sidebar-ring absolute top-1 right-1 grid size-6 place-items-center rounded-md outline-hidden transition-opacity focus-visible:opacity-100 focus-visible:ring-2 max-md:top-0.5 max-md:size-10",
              !project.pinnedAt &&
                "md:opacity-0 md:group-hover/menu-sub-item:opacity-100",
            )}
          >
            <Pin
              className={cn(
                "size-3.5 max-md:size-4",
                project.pinnedAt && "fill-current",
              )}
            />
          </button>
        </SidebarMenuSubItem>
      ))}
      {rest.length ? (
        <SidebarMenuSubItem>
          <SidebarMenuSubButton
            asChild
            className={cn(ROW, "text-sidebar-foreground/70 w-full")}
          >
            <button
              type="button"
              aria-expanded={all}
              onClick={() => setAll(!all)}
            >
              <ChevronDown
                className={cn(
                  "mx-0.5 transition-transform duration-200 motion-reduce:transition-none",
                  all && "rotate-180",
                )}
              />
              <span className="flex-1 text-left">
                {all ? "Show less" : `Show ${rest.length} more`}
              </span>
              {all ? null : <UnreadCount count={hidden} className="shrink-0" />}
            </button>
          </SidebarMenuSubButton>
        </SidebarMenuSubItem>
      ) : null}
    </SidebarMenuSub>
  );
}
