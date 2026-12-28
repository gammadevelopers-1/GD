"use client";

import { AheadLink } from "@/components/admin/ahead";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export const ICON_TOOL =
  "text-muted-foreground hover:text-foreground relative size-10 max-sm:max-w-12 max-sm:min-w-0 max-sm:flex-1 md:size-8";

// A boxed icon button that says its name on hover. With href it is a link.
export function IconTool({
  label,
  href,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "asChild"> & {
  label: string;
  href?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type={href ? undefined : "button"}
          variant="outline"
          size="icon"
          aria-label={label}
          asChild={Boolean(href)}
          className={cn(ICON_TOOL, className)}
          {...props}
        >
          {href ? <AheadLink href={href}>{children}</AheadLink> : children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
