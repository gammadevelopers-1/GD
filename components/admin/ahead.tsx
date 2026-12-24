"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const PAUSE = 60;
const FRESH_MS = 20_000;
const KEPT_MS = 180_000;

const askedAt = new Map<string, number>();
let openedOld: string | null = null;

// Loads the whole page while the pointer is on its link, so a click shows it at once.
export function useAhead(href: string) {
  const [near, setNear] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function wake() {
    window.clearTimeout(timer.current);
    if (Date.now() - (askedAt.get(href) ?? 0) > KEPT_MS)
      askedAt.set(href, Date.now());
    setNear(true);
  }

  return {
    prefetch: near ? true : null,
    onPointerEnter: () => {
      timer.current = window.setTimeout(wake, PAUSE);
    },
    onPointerLeave: () => {
      window.clearTimeout(timer.current);
      setNear(false);
    },
    onTouchStart: wake,
    opening: () => {
      const asked = askedAt.get(href);
      openedOld = asked && Date.now() - asked > FRESH_MS ? href : null;
      askedAt.delete(href);
    },
  };
}

export function AheadLink({
  href,
  onClick,
  ...props
}: Omit<React.ComponentProps<typeof Link>, "href" | "prefetch"> & {
  href: string;
}) {
  const { opening, ...ahead } = useAhead(href);
  return (
    <Link
      {...props}
      {...ahead}
      href={href}
      onClick={(event) => {
        opening();
        onClick?.(event);
      }}
    />
  );
}

// A page loaded ahead some time ago shows at once, then gets its latest data.
export function RefreshOld() {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (openedOld?.split("?")[0] !== pathname) return;
    openedOld = null;
    router.refresh();
  }, [pathname, router]);
  return null;
}
