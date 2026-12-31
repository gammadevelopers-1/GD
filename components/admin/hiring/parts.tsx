"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ToneBadge } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const careersLink = (origin: string, slug: string) =>
  `${origin}/careers/${slug}`;

export function OpenBadge({ open }: { open: boolean }) {
  return open ? (
    <ToneBadge tone="ok">Open</ToneBadge>
  ) : (
    <ToneBadge tone="muted">Closed</ToneBadge>
  );
}

export function CopyLink({
  link,
  label = "Copy link",
  className,
}: {
  link: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      className={cn("relative z-10", className)}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(link);
          setCopied(true);
          toast.success("Link copied");
          window.setTimeout(() => setCopied(false), 1800);
        } catch {
          toast.error("Could not copy. Select the link and copy it.");
        }
      }}
    >
      {copied ? (
        <Check data-icon="inline-start" />
      ) : (
        <Copy data-icon="inline-start" />
      )}
      {copied ? "Copied" : label}
    </Button>
  );
}

export function metaLine(parts: string[]) {
  return parts.filter(Boolean).join(" · ");
}
