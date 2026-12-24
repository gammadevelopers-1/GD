"use client";

import {
  setQuery,
  useQuery,
  useSearchScope,
} from "@/lib/hooks/use-search-scope";

export function PageSearch({
  label,
  placeholder,
}: {
  label: string;
  placeholder: string;
}) {
  useSearchScope({ label, placeholder, value: useQuery(), search: setQuery });
  return null;
}
