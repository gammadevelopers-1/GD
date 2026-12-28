"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { markPageRead } from "@/app/(admin)/notifications/actions";

// Put on a page that alerts link to. Seeing the page reads them.
export function PageAlerts({ path, news }: { path: string; news?: string }) {
  const router = useRouter();
  useEffect(() => {
    void markPageRead(path).then(
      (count) => (count ? router.refresh() : null),
      () => null,
    );
  }, [path, news, router]);
  return null;
}
