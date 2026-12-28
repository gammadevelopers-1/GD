"use client";

import Link from "next/link";
import { MoreHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type RowAction = {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  run?: () => void;
  // A page here, or with "file" a download and with "outside" another site.
  href?: string;
  opens?: "file" | "outside";
  danger?: boolean;
  // Only on a phone. A wide screen shows it somewhere else in the row.
  phone?: boolean;
};

function ActionLink({
  action: { href = "", opens },
  ...props
}: { action: RowAction } & Omit<React.ComponentProps<"a">, "href">) {
  if (!opens) return <Link href={href} prefetch={false} {...props} />;
  return (
    <a
      href={href}
      target={opens === "outside" ? "_blank" : undefined}
      rel="noopener noreferrer"
      {...props}
    />
  );
}

// The icons of a row. On a phone the first ones stay, the rest go in one menu.
export function RowActions({
  name,
  actions,
  keep = actions.length > 2 ? 0 : 2,
  busy = false,
  className,
}: {
  name: string;
  actions: RowAction[];
  // How many stay on a phone.
  keep?: number;
  busy?: boolean;
  className?: string;
}) {
  if (!actions.length) return null;
  const menu = actions.slice(keep);
  return (
    <div className={cn("flex shrink-0 items-center gap-1.5", className)}>
      {actions.map((action, index) => {
        const { label, icon: Icon, run, href, danger, phone } = action;
        const look = cn(
          "text-muted-foreground size-10 md:size-8",
          danger && "hover:bg-destructive/10 hover:text-destructive",
          index >= keep && "max-md:hidden",
          phone && "md:hidden",
        );
        return (
          <Tooltip key={label}>
            <TooltipTrigger asChild>
              {href ? (
                <Button asChild variant="outline" size="icon" className={look}>
                  <ActionLink action={action} aria-label={`${label} ${name}`}>
                    <Icon />
                  </ActionLink>
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label={`${label} ${name}`}
                  disabled={busy}
                  onClick={run}
                  className={look}
                >
                  <Icon />
                </Button>
              )}
            </TooltipTrigger>
            <TooltipContent>{label}</TooltipContent>
          </Tooltip>
        );
      })}
      {menu.length ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={busy}
              aria-label={`Options for ${name}`}
              className="text-muted-foreground size-10 md:hidden"
            >
              {busy ? <Spinner /> : <MoreHorizontal />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48">
            {menu.map((action) => {
              const { label, icon: Icon, run, href, danger } = action;
              return href ? (
                <DropdownMenuItem key={label} asChild className="h-11">
                  <ActionLink action={action}>
                    <Icon />
                    {label}
                  </ActionLink>
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  key={label}
                  variant={danger ? "destructive" : "default"}
                  onSelect={run}
                  className="h-11"
                >
                  <Icon />
                  {label}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}
