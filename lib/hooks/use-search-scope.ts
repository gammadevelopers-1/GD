"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";

import type { SearchHit } from "@/lib/chat/search";

export type SearchScope = {
  // Shown in the top bar's search as "in <label>".
  label: string;
  placeholder: string;
  value: string;
  busy?: boolean;
  search: (text: string) => void;
  // Things on the page that can be searched one at a time.
  modes?: { value: string; label: string }[];
  mode?: string;
  setMode?: (mode: string) => void;
  // Matches to list under the search box, the best one first.
  hits?: SearchHit[];
  at?: number;
  goTo?: (index: number) => void;
};

let current: SearchScope | null = null;
const listeners = new Set<() => void>();

function set(next: SearchScope | null) {
  current = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useCurrentScope = () =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );

// A page calls this and the search in the top bar searches that page.
export function useSearchScope(scope: SearchScope) {
  const { label, placeholder, value, busy = false, modes, mode } = scope;
  const { hits, at } = scope;
  const latest = useRef(scope);
  const mine = useRef<SearchScope | null>(null);

  useEffect(() => {
    latest.current = scope;
  });
  useEffect(() => {
    mine.current = {
      label,
      placeholder,
      value,
      busy,
      modes,
      mode,
      hits,
      at,
      search: (text) => latest.current.search(text),
      setMode: (next) => latest.current.setMode?.(next),
      goTo: (index) => latest.current.goTo?.(index),
    };
    set(mine.current);
  }, [label, placeholder, value, busy, modes, mode, hits, at]);
  useEffect(
    () => () => {
      if (current === mine.current) set(null);
    },
    [],
  );
}

// For lists that are already on the page and only need filtering.
export const useQuery = () => useSearchParams().get("q") ?? "";

export function setQuery(text: string) {
  const url = new URL(window.location.href);
  if (text) url.searchParams.set("q", text);
  else url.searchParams.delete("q");
  window.history.replaceState(null, "", url);
}
