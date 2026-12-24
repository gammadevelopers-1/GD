"use client";

import { useEffect } from "react";

import { useMarkProject } from "@/lib/hooks/use-project-here";

let counted: string | null = null;

// Marks the project in the sidebar and counts the visit. Going between a
// project and its own tasks is one visit.
export function ProjectHere({ id }: { id: string | null }) {
  useMarkProject(id);
  useEffect(() => {
    if (!id || counted === id) return;
    counted = id;
    void fetch("/api/tasks/visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project: id }),
      keepalive: true,
    }).catch(() => {});
  }, [id]);
  return null;
}
