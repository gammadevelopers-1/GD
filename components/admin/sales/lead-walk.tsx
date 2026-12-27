"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { WaitIcon } from "@/components/admin/link-wait";
import { useArrowKeys } from "@/components/admin/sales/nav";
import { BackLink } from "@/components/admin/back-link";
import { Button } from "@/components/ui/button";

export type Walk = {
  ids: string[];
  back: string;
  start: number;
  total: number;
  next: string | null;
  // Where the arrow back goes to, when it is not the campaign.
  label?: string;
};

const KEY = "sales-walk";

export function keepWalk(walk: Walk) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(walk));
  } catch {}
}

const still = () => () => {};

function readWalk() {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function LeadWalk({
  id,
  back,
  children,
}: {
  id: string;
  back: { href: string; label: string };
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const saved = useSyncExternalStore(still, readWalk, () => null);
  const walk = useMemo(() => {
    const found = saved ? (JSON.parse(saved) as Walk) : null;
    return found?.ids.includes(id) ? found : null;
  }, [saved, id]);
  const at = walk ? walk.ids.indexOf(id) : -1;
  const page = (to: string | undefined) =>
    to ? `/sales/people/${to}` : undefined;
  const before = walk ? page(walk.ids[at - 1]) : undefined;
  const after = walk
    ? (page(walk.ids[at + 1]) ?? walk.next ?? undefined)
    : undefined;

  useArrowKeys((way) => {
    const to = way < 0 ? before : after;
    if (to) router.push(to);
  });

  const arrow = (
    to: string | undefined,
    label: string,
    Icon: typeof ChevronLeft,
  ) =>
    to ? (
      <Button asChild variant="ghost" size="icon-lg">
        <Link href={to} aria-label={label} title={label}>
          <WaitIcon icon={Icon} />
        </Link>
      </Button>
    ) : (
      <Button
        type="button"
        variant="ghost"
        size="icon-lg"
        aria-label={label}
        disabled
      >
        <Icon />
      </Button>
    );

  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <BackLink href={walk?.back ?? back.href}>
        {walk?.label ?? back.label}
      </BackLink>
      <div className="flex items-center gap-2">
        {walk ? (
          <nav aria-label="Leads" className="mr-1 flex items-center">
            {arrow(before, "Previous lead", ChevronLeft)}
            <span className="text-muted-foreground px-1 text-[13px] whitespace-nowrap tabular-nums">
              {(walk.start + at + 1).toLocaleString("en-US")} of{" "}
              {walk.total.toLocaleString("en-US")}
            </span>
            {arrow(after, "Next lead", ChevronRight)}
          </nav>
        ) : null}
        {children}
      </div>
    </div>
  );
}
