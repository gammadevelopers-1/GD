"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { WaitIcon } from "@/components/admin/link-wait";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function BackLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Button
      asChild
      variant="admin-secondary"
      size="none"
      className={cn(
        "h-9 max-w-full gap-1.5 pr-3 pl-2.5 text-[13px] shadow-xs md:h-8",
        className,
      )}
    >
      <Link href={href}>
        <WaitIcon icon={ArrowLeft} className="size-4 shrink-0" />
        <span className="truncate">{children}</span>
      </Link>
    </Button>
  );
}
