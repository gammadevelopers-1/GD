"use client";

import { ArrowLeft } from "lucide-react";

import { HoverLink, WaitIcon } from "@/components/admin/link-wait";
import { TOP_ICON } from "@/components/admin/top-bar";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useMarkBack, usePageBack } from "@/lib/hooks/use-page-back";

// A page that shows this gets a back arrow in the top bar.
export function PageBack({ href, label }: { href: string; label: string }) {
  useMarkBack(href, label);
  return null;
}

export function TopBack() {
  const back = usePageBack();
  if (!back) return null;
  const label = `Back to ${back.label}`;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button asChild variant="ghost" size="icon" className={TOP_ICON}>
          <HoverLink href={back.href} aria-label={label} mark={false}>
            <WaitIcon icon={ArrowLeft} />
          </HoverLink>
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
