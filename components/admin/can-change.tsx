"use client";

import { createContext, useContext } from "react";

import type { TabLevel } from "@/lib/team/tabs";
import { cn } from "@/lib/utils";

type Access = { here: boolean; levels: Record<string, TabLevel> | null };

const CanChange = createContext<Access>({ here: true, levels: null });

export const CanChangeProvider = CanChange.Provider;

export const useCanChange = () => useContext(CanChange).here;

export function useTab(key: string) {
  const { levels } = useContext(CanChange);
  const level = levels ? levels[key] : "write";
  return { see: Boolean(level), change: level === "write" };
}

// For a page whose own rule is not the one of its tab.
export function CanChangeHere({
  on,
  children,
}: {
  on: boolean;
  children: React.ReactNode;
}) {
  const { levels } = useContext(CanChange);
  return <CanChange value={{ here: on, levels }}>{children}</CanChange>;
}

export function WriteOnly({ children }: { children: React.ReactNode }) {
  return useCanChange() ? children : null;
}

export function Fields({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset
      disabled={!useCanChange()}
      className={cn(
        "min-w-0 [&_:disabled]:cursor-default [&_:disabled]:opacity-100 [&_:disabled_.lucide-chevron-down]:hidden",
        className,
      )}
    >
      {children}
    </fieldset>
  );
}
