"use client";

import { useSearchScope, type SearchScope } from "@/lib/hooks/use-search-scope";

// Turns the top bar's search on for whatever is on screen while this is shown.
export function PageScope(scope: SearchScope) {
  useSearchScope(scope);
  return null;
}
