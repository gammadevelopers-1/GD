"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { createProject } from "@/app/(admin)/tasks/actions";
import { BUTTON_SECONDARY, INPUT, TONE_SOFT } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";
import {
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  TASK_STATUS_TONE,
  type TaskStatus,
  type WorkPerson,
  type WorkProject,
} from "@/lib/work/tasks";

export const FIELD_LABEL =
  "mb-1.5 block font-mono text-[9px] tracking-[0.16em] text-black/45 uppercase";

export const SELECT = cn(INPUT, "h-10 md:h-8 appearance-none bg-white pr-8");

const NEW_PROJECT = "__new__";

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

export function StatusPill({ status }: { status: TaskStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium whitespace-nowrap",
        TONE_SOFT[TASK_STATUS_TONE[status]],
      )}
    >
      {TASK_STATUS_LABEL[status]}
    </span>
  );
}

export function StatusSelect({
  id,
  value,
  onChange,
}: {
  id?: string;
  value: TaskStatus;
  onChange: (status: TaskStatus) => void;
}) {
  return (
    <SelectShell>
      <select
        id={id}
        className={SELECT}
        value={value}
        onChange={(event) => onChange(event.target.value as TaskStatus)}
      >
        {TASK_STATUSES.map((status) => (
          <option key={status} value={status}>
            {TASK_STATUS_LABEL[status]}
          </option>
        ))}
      </select>
    </SelectShell>
  );
}

export function PersonSelect({
  id,
  people,
  value,
  onChange,
}: {
  id?: string;
  people: WorkPerson[];
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  return (
    <SelectShell>
      <select
        id={id}
        className={SELECT}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value || null)}
      >
        <option value="">No one yet</option>
        {people.map((person) => (
          <option key={person.id} value={person.id}>
            {person.name}
          </option>
        ))}
      </select>
    </SelectShell>
  );
}

// A project picker that can also add a new project on the spot.
export function ProjectSelect({
  id,
  projects,
  value,
  onChange,
  onCreated,
}: {
  id?: string;
  projects: WorkProject[];
  value: string | null;
  onChange: (id: string | null) => void;
  onCreated: (project: WorkProject) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();

  function add() {
    startTransition(async () => {
      const result = await createProject(name);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      onCreated(result.data);
      onChange(result.data.id);
      setName("");
      setAdding(false);
      toast.success(`Project "${result.data.name}" added`);
    });
  }

  if (adding) {
    return (
      <div className="flex gap-2">
        <input
          id={id}
          autoFocus
          className={cn(INPUT, "h-10 md:h-8")}
          placeholder="New project name"
          value={name}
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              if (name.trim()) add();
            }
            if (event.key === "Escape") {
              event.preventDefault();
              setAdding(false);
            }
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
          onClick={() => setAdding(false)}
        >
          Cancel
        </button>
      </div>
    );
  }

  return (
    <SelectShell>
      <select
        id={id}
        className={SELECT}
        value={value ?? ""}
        onChange={(event) => {
          if (event.target.value === NEW_PROJECT) {
            setAdding(true);
            return;
          }
          onChange(event.target.value || null);
        }}
      >
        <option value="">No project</option>
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
        <option value={NEW_PROJECT}>+ New project…</option>
      </select>
    </SelectShell>
  );
}

export function SelectShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative">
      {children}
      <svg
        aria-hidden
        viewBox="0 0 12 12"
        className="pointer-events-none absolute top-1/2 right-3 size-3 -translate-y-1/2 text-black/40"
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
      <button
        type="button"
        className={cn(BUTTON_SECONDARY, "h-10 md:h-8")}
        onClick={() => setOpen(true)}
      >
        <Plus className="size-4" />
        New project
      </button>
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
