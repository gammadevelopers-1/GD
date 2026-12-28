"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessagesSquare, Moon, Sun } from "lucide-react";

import { useTheme } from "@/components/admin/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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

export function ChatButton({
  unread,
  href = "/chat",
}: {
  unread: number;
  href?: string;
}) {
  const here = usePathname();
  const active = here === href || here.startsWith(`${href}/`);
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
            href={href}
            aria-current={active ? "page" : undefined}
            aria-label={unread ? `Chat, ${unread} unread` : "Chat"}
          >
            <MessagesSquare />
            <TopBadge count={unread} />
          </Link>
        </Button>
      </TooltipTrigger>
      <TooltipContent>Chat</TooltipContent>
    </Tooltip>
  );
}
