"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { createProject } from "@/app/(admin)/tasks/actions";
import { Button } from "@/components/ui/button";
import { BUTTON_SECONDARY, INPUT } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";
import type { WorkProject } from "@/lib/work/tasks";

export const FIELD_LABEL =
  "mb-1.5 block font-mono text-[9px] tracking-[0.16em] text-black/55 uppercase";

export const SELECT = cn(INPUT, "h-10 md:h-8 appearance-none bg-white pr-8");

export function Field({
  label,
  htmlFor,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className={FIELD_LABEL}>
        {label}
      </label>
      {children}
    </div>
  );
}

export function SelectShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative">
      {children}
      <svg
        aria-hidden
        viewBox="0 0 12 12"
        className="pointer-events-none absolute top-1/2 right-3 size-3 -translate-y-1/2 text-black/55"
      >
        <path
          d="M3 4.5 6 7.5 9 4.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

export function AddProjectButton({
  onCreated,
}: {
  onCreated?: (project: WorkProject) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();

  function add() {
    startTransition(async () => {
      const result = await createProject(name);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Project "${result.data.name}" added`);
      onCreated?.(result.data);
      setName("");
      setOpen(false);
    });
  }

  if (!open) {
    return (
      <Button
        type="button"
        variant="admin-cta"
        size="admin-lg"
        onClick={() => setOpen(true)}
      >
        <Plus className="size-4" />
        New project
      </Button>
    );
  }

  return (
    <div className="flex gap-2">
      <input
        autoFocus
        className={cn(INPUT, "h-10 sm:w-64 md:h-8")}
        placeholder="Project name"
        value={name}
        maxLength={120}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && name.trim()) add();
          if (event.key === "Escape") setOpen(false);
        }}
      />
      <button
        type="button"
        className={cn(BUTTON_SECONDARY, "h-10 shrink-0 md:h-8")}
        disabled={pending || !name.trim()}
        onClick={add}
      >
        {pending ? "Adding…" : "Add"}
      </button>
      <button
        type="button"
        className={cn(BUTTON_SECONDARY, "h-10 shrink-0 md:h-8")}
        onClick={() => setOpen(false)}
      >
        Cancel
      </button>
    </div>
  );
}
