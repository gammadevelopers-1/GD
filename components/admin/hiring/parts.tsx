"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

import { setCampaignOpen } from "@/app/(admin)/hiring/actions";
import { ToneBadge } from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { CampaignRow } from "@/data/hiring";
import { cn } from "@/lib/utils";

export const careersLink = (origin: string, slug: string) =>
  `${origin}/careers/${slug}`;

// Taking CVs or not. A switch for whoever runs the campaign.
export function OpenSwitch({
  row,
  canEdit,
  className,
}: {
  row: CampaignRow;
  canEdit: boolean;
  className?: string;
}) {
  const { pending, save } = useSave();
  const open = pending ? !row.isOpen : row.isOpen;
  if (!canEdit)
    return (
      <ToneBadge tone={row.isOpen ? "ok" : "muted"}>
        {row.isOpen ? "Open" : "Closed"}
      </ToneBadge>
    );
  return (
    <label
      className={cn(
        "relative z-10 inline-flex cursor-pointer items-center gap-2 text-[13px] leading-5",
        open ? "text-foreground" : "text-muted-foreground",
        className,
      )}
    >
      <Switch
        size="sm"
        checked={open}
        disabled={pending}
        aria-label={`${row.title} takes CVs`}
        onCheckedChange={(next) =>
          save(() => setCampaignOpen(row.id, next), {
            notice: next
              ? "Open. People can send their CV."
              : "Closed. The page stops taking CVs.",
            loud: true,
          })
        }
      />
      {open ? "Open" : "Closed"}
    </label>
  );
}

export async function copyText(text: string, notice = "Link copied") {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(notice);
    return true;
  } catch {
    toast.message(text);
    return false;
  }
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
        if (!(await copyText(link))) return;
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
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

// The open tab lives in the address, so a link or a reload keeps it.
export function useTab<T extends string>(tabs: readonly T[], first: T) {
  const asked = useSearchParams().get("tab");
  const tab = tabs.find((item) => item === asked) ?? first;
  const setTab = (next: string) => {
    const url = new URL(window.location.href);
    if (next === first) url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
  };
  return [tab, setTab] as const;
}

// Says how coming back from Google went, and tidies the address.
export function useReturnNotice(
  name: string,
  messages: Record<string, [ok: boolean, text: string]>,
) {
  const result = useSearchParams().get(name);
  useEffect(() => {
    const found = result ? messages[result] : null;
    if (!found) return;
    if (found[0]) toast.success(found[1], { id: name });
    else toast.error(found[1], { id: name });
    const url = new URL(window.location.href);
    url.searchParams.delete(name);
    window.history.replaceState(null, "", url);
  }, [result, name, messages]);
}

const WIDE = "(min-width: 64rem)";

// Two columns fit.
export function useWide() {
  return useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener("change", changed);
      return () => query.removeEventListener("change", changed);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

export { metaLine } from "@/lib/hiring/fields";
