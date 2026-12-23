"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Download, MessagesSquare, Moon, Sun } from "lucide-react";

import { useInstall } from "@/components/admin/install-app";
import { useTheme } from "@/components/admin/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { usePush } from "@/lib/hooks/use-push";
import { cn } from "@/lib/utils";

export const TOP_ICON =
  "relative size-10 shrink-0 rounded-lg text-black/60 hover:bg-black/[0.06] hover:text-black data-[state=open]:bg-black/[0.06] md:size-8 [&_svg]:size-4.5 md:[&_svg]:size-4";

export function TopBadge({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span
      aria-hidden
      className="bg-brand text-gd-ink absolute top-1 right-1 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] leading-none font-semibold tabular-nums md:-top-0.5 md:-right-0.5"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

export function InstallButton() {
  const { state, installed } = usePush();
  const { install, pending, steps } = useInstall();
  if (installed) return null;

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Install app"
            disabled={pending}
            onClick={install}
            className={cn(TOP_ICON, state === "loading" && "invisible")}
          >
            <Download />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Install app</TooltipContent>
      </Tooltip>
      {steps}
    </>
  );
}

export function ThemeButton() {
  const { theme, toggle } = useTheme();
  const label = theme === "dark" ? "Light mode" : "Dark mode";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          onClick={toggle}
          className={TOP_ICON}
        >
          {theme === "dark" ? <Sun /> : <Moon />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function ChatButton({ unread }: { unread: number }) {
  const active = usePathname() === "/chat";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          asChild
          variant="ghost"
          size="icon"
          className={cn(
            TOP_ICON,
            active &&
              "bg-gd-green/14 text-gd-green-ink hover:bg-gd-green/20 hover:text-gd-green-ink",
          )}
        >
          <Link
            href="/chat"
            aria-current={active ? "page" : undefined}
            aria-label={unread ? `Team chat, ${unread} unread` : "Team chat"}
          >
            <MessagesSquare />
            <TopBadge count={unread} />
          </Link>
        </Button>
      </TooltipTrigger>
      <TooltipContent>Team chat</TooltipContent>
    </Tooltip>
  );
}
