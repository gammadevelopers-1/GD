import type { WorkProject } from "@/lib/work/tasks";

export type NavProject = WorkProject & {
  unread: number;
  visits: number;
  pinnedAt: string | null;
};

const SHOWN = 5;

// Pinned ones first, in the order they were pinned, then the most visited.
export function sortForNav(projects: NavProject[]) {
  const pinned = projects
    .filter((project) => project.pinnedAt)
    .sort((a, b) => a.pinnedAt!.localeCompare(b.pinnedAt!));
  const others = projects
    .filter((project) => !project.pinnedAt)
    .sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name));
  const room = Math.max(SHOWN - pinned.length, 0);
  return {
    first: [...pinned, ...others.slice(0, room)],
    rest: others.slice(room),
  };
}
