"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { newestNotification } from "@/app/(admin)/notifications/actions";

const POLL_MS = 60_000;

export function useBellNews(latestAt: string | null) {
  const router = useRouter();

  useEffect(() => {
    let live = true;
    let busy = false;

    const check = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const newest = await newestNotification();
        if (live && newest && newest !== latestAt) router.refresh();
      } catch {
        return;
      } finally {
        busy = false;
      }
    };
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "news") router.refresh();
    };

    const timer = window.setInterval(check, POLL_MS);
    document.addEventListener("visibilitychange", check);
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
    };
  }, [latestAt, router]);
}
