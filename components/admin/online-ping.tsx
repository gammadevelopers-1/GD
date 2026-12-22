"use client";

import { useOnline } from "@/lib/hooks/use-presence";

export function OnlinePing() {
  useOnline();
  return null;
}
