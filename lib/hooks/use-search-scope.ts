"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";

export type SearchScope = {
  // Shown in the top bar's search as "in <label>".
  label: string;
  placeholder: string;
  value: string;
  busy?: boolean;
  search: (text: string) => void;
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
export function useSearchScope({
  label,
  placeholder,
  value,
  busy = false,
  search,
}: SearchScope) {
  const latest = useRef(search);
  const mine = useRef<SearchScope | null>(null);

  useEffect(() => {
    latest.current = search;
  });
  useEffect(() => {
    mine.current = {
      label,
      placeholder,
      value,
      busy,
      search: (text) => latest.current(text),
    };
    set(mine.current);
  }, [label, placeholder, value, busy]);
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
