"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { seeReport } from "@/app/(admin)/performance/actions";

// Opening the new report takes its line off the dashboard.
export function SeenReport({ week }: { week: string }) {
  const router = useRouter();
  useEffect(() => {
    seeReport(week)
      .then(() => router.refresh())
      .catch(() => null);
  }, [router, week]);
  return null;
}
