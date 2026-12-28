"use client";

import { useState } from "react";

import { DiffCount, DiffView } from "@/components/contracts/diff-view";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PANEL } from "@/lib/admin-ui";
import type { Diff } from "@/lib/contracts/diff";
import { cn } from "@/lib/utils";

// One version: what changed in it, and the whole text.
export function ContractBody({
  diff,
  since,
  children,
}: {
  // null for the first one, there is nothing to compare it with.
  diff: Diff | null;
  since: string;
  children: React.ReactNode;
}) {
  const [tab, setTab] = useState<"changes" | "full">(diff ? "changes" : "full");
  return (
    <section
      className={cn(PANEL, "min-w-0 overflow-hidden rounded-2xl bg-white")}
    >
      {diff ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-black/[0.06] px-3 py-2.5 sm:px-4">
          <Tabs
            value={tab}
            onValueChange={(next) => setTab(next as typeof tab)}
          >
            <TabsList className="max-md:h-11!">
              <TabsTrigger value="changes">Changes since {since}</TabsTrigger>
              <TabsTrigger value="full">Full contract</TabsTrigger>
            </TabsList>
          </Tabs>
          <span className="ml-auto">
            <DiffCount diff={diff} />
          </span>
        </div>
      ) : null}
      {diff && tab === "changes" ? (
        <DiffView diff={diff} />
      ) : (
        <div className="px-5 py-6 sm:px-8 sm:py-8 [&_.idea-prose>:first-child]:mt-0!">
          {children}
        </div>
      )}
    </section>
  );
}
