import { ChevronLeft } from "lucide-react";

import { AheadLink } from "@/components/admin/ahead";
import { FOCUS_RING } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";

export function BackLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <AheadLink
      href={href}
      className={cn(
        "text-muted-foreground hover:text-foreground mb-2 -ml-1 inline-flex min-h-10 max-w-full items-center gap-1 rounded text-[13px] md:min-h-6",
        FOCUS_RING,
      )}
    >
      <ChevronLeft className="size-4 shrink-0" />
      <span className="truncate">{children}</span>
    </AheadLink>
  );
}

export const ProjectCrumb = ({
  project,
}: {
  project: { id: string; name: string };
}) => (
  <BackLink href={`/tasks/projects/${project.id}`}>{project.name}</BackLink>
);
