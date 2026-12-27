"use client";

import { useSyncExternalStore } from "react";

import type { Step } from "@/lib/sales/types";

export type AskLead = { id: string; name: string };

export type Ask =
  | { kind: "result"; id: string }
  | { kind: "next"; lead: AskLead }
  | { kind: "remind"; lead: AskLead }
  | { kind: "send"; step: Step };

let current: Ask | null = null;
const watchers = new Set<() => void>();

const watch = (onChange: () => void) => {
  watchers.add(onChange);
  return () => {
    watchers.delete(onChange);
  };
};

// Opens one of the Sales pop ups from any page. AskHost shows it.
export function ask(next: Ask | null) {
  current = next;
  for (const tell of watchers) tell();
}

export const useAsk = () =>
  useSyncExternalStore(
    watch,
    () => current,
    () => null,
  );
