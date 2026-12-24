"use client";

import { useEffect, useSyncExternalStore } from "react";

let here: string | null = null;
const listeners = new Set<() => void>();

function set(next: string | null) {
  here = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// The project of the open page, also when that page is one of its tasks.
export const useProjectHere = () =>
  useSyncExternalStore(
    subscribe,
    () => here,
    () => null,
  );

export function useMarkProject(id: string | null) {
  useEffect(() => {
    if (!id) return;
    set(id);
    return () => {
      if (here === id) set(null);
    };
  }, [id]);
}
