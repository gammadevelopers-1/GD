"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";

type Back = { href: string; label: string };

let current: Back | null = null;
const listeners = new Set<() => void>();

function set(next: Back | null) {
  current = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const usePageBack = () =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );

export function useMarkBack(href: string, label: string) {
  useLayoutEffect(() => {
    const mine = { href, label };
    set(mine);
    return () => {
      if (current === mine) set(null);
    };
  }, [href, label]);
}
