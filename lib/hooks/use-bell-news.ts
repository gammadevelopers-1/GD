"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { newsStamp } from "@/app/(admin)/notifications/actions";

const POLL_MS = 20_000;

// Takes away what this device still shows but was read somewhere else.
async function clearShown(tags: string[], at: string) {
  const registration = await navigator.serviceWorker?.getRegistration();
  const shown = (await registration?.getNotifications()) ?? [];
  for (const item of shown) {
    const { at: made, href } = (item.data ?? {}) as Record<string, string>;
    if (tags.includes(item.tag) || tags.includes(href)) continue;
    if (!made || Date.parse(made) < Date.parse(at)) item.close();
  }
}

export function useBellNews({
  stamp,
  tags,
  at,
}: {
  stamp: string | null;
  tags: string[];
  at: string | null;
}) {
  const router = useRouter();

  useEffect(() => {
    if (at) void clearShown(tags, at).catch(() => null);
  }, [tags, at]);

  useEffect(() => {
    let live = true;
    let busy = false;

    const check = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const now = await newsStamp();
        if (live && now && now !== stamp) router.refresh();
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
  }, [stamp, router]);
}
