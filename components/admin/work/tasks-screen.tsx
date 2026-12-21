"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { FolderKanban, ListChecks, Plus, Search } from "lucide-react";
import { toast } from "sonner";

import { createTask, setTaskStatus } from "@/app/(admin)/tasks/actions";
import { EmptyState } from "@/components/admin/empty-state";
import { PeopleAccounts } from "@/components/admin/work/people-accounts";
import {
  Field,
  PersonSelect,
  ProjectSelect,
  SELECT,
  SelectShell,
  StatusSelect,
} from "@/components/admin/work/fields";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  INPUT,
  PANEL,
  TONE_SOFT,
} from "@/lib/admin-ui";
import { cn } from "@/lib/utils";
import {
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  TASK_STATUS_TONE,
  dayLabel,
  taskCode,
  weekLabel,
  type Account,
  type TaskStatus,
  type WorkPerson,
  type WorkProject,
  type WorkTask,
} from "@/lib/work/tasks";

type WeekOption = { key: string; label: string; from: string };

export function TasksScreen({
  tasks,
  people,
  projects,
  weeks,
  thisWeek,
  today,
  filters,
  me,
  accounts,
}: {
  tasks: WorkTask[];
  people: WorkPerson[];
  projects: WorkProject[];
  me: string | null;
  accounts: Account[] | null;
  weeks: WeekOption[];
  thisWeek: string;
  today: string;
  filters: {
    week: string;
    person: string;
    project: string;
    status: string;
    q: string;
  };
}) {
  const [creating, setCreating] = useState(false);
  const done = tasks.filter((task) => task.status === "done").length;
  const filtered =
    filters.week !== "all" ||
    Boolean(filters.person || filters.project || filters.status || filters.q);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="font-display text-[2rem] leading-none font-semibold tracking-[-0.05em] text-[#14171a] sm:text-[2.5rem]">
          Tasks
        </h1>
        <div className="flex flex-wrap gap-2">
          {accounts ? (
            <PeopleAccounts people={people} accounts={accounts} />
          ) : null}
          <Link href="/tasks/projects" className={cn(BUTTON_SECONDARY, "h-10")}>
            <FolderKanban className="size-4" />
            Projects
          </Link>
          <button
            type="button"
            className={cn(BUTTON_PRIMARY, "h-10")}
            onClick={() => setCreating(true)}
          >
            <Plus className="size-4" />
            New task
          </button>
        </div>
      </div>

      <Filters
        people={people}
        projects={projects}
        weeks={weeks}
        thisWeek={thisWeek}
        filters={filters}
      />

      <p className="px-1 text-xs text-black/50">
        {tasks.length === 1 ? "1 task" : `${tasks.length} tasks`}
        {tasks.length ? ` · ${done} done` : ""}
      </p>

      {tasks.length ? (
        <TaskTable tasks={tasks} />
      ) : (
        <EmptyState
          icon={ListChecks}
          title={filtered ? "No tasks match" : "No tasks yet"}
          description={
            filtered
              ? "Try another week, person, project or status."
              : "Add the first one with New task."
          }
        />
      )}

      <NewTaskDialog
        open={creating}
        onOpenChange={setCreating}
        people={people}
        projects={projects}
        today={today}
        defaults={{
          personId: filters.person || null,
          managerId: me,
          projectId: filters.project || null,
        }}
      />
    </div>
  );
}

function Filters({
  people,
  projects,
  weeks,
  thisWeek,
  filters,
}: {
  people: WorkPerson[];
  projects: WorkProject[];
  weeks: WeekOption[];
  thisWeek: string;
  filters: {
    week: string;
    person: string;
    project: string;
    status: string;
    q: string;
  };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [search, setSearch] = useState(filters.q);
  const [, startTransition] = useTransition();

  function set(name: string, value: string) {
    const next = new URLSearchParams(searchParams.toString());
    if (value) next.set(name, value);
    else next.delete(name);
    if (name === "week" && value === thisWeek) next.delete("week");
    const query = next.toString();
    startTransition(() => {
      router.replace(query ? `${pathname}?${query}` : pathname, {
        scroll: false,
      });
    });
  }

  useEffect(() => {
    if (search === filters.q) return;
    const timer = setTimeout(() => set("q", search.trim()), 300);
    return () => clearTimeout(timer);
    // set() only reads the current URL; re-running on it would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const weekKnown = weeks.some((week) => week.key === filters.week);

  return (
    <div
      className={cn(PANEL, "grid gap-2 p-2.5 sm:grid-cols-2 lg:grid-cols-5")}
    >
      <SelectShell>
        <select
          aria-label="Week"
          className={SELECT}
          value={filters.week}
          onChange={(event) => set("week", event.target.value)}
        >
          <option value="all">All weeks</option>
          {!weekKnown && filters.week !== "all" ? (
            <option value={filters.week}>{filters.week}</option>
          ) : null}
          {weeks.map((week) => (
            <option key={week.key} value={week.key}>
              {week.label}
              {week.key === thisWeek
                ? " · this week"
                : ` · from ${dayLabel(week.from)}`}
            </option>
          ))}
        </select>
      </SelectShell>

      <SelectShell>
        <select
          aria-label="Person"
          className={SELECT}
          value={filters.person}
          onChange={(event) => set("person", event.target.value)}
        >
          <option value="">Everyone</option>
          {people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
        </select>
      </SelectShell>

      <SelectShell>
        <select
          aria-label="Project"
          className={SELECT}
          value={filters.project}
          onChange={(event) => set("project", event.target.value)}
        >
          <option value="">All projects</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      </SelectShell>

      <SelectShell>
        <select
          aria-label="Status"
          className={SELECT}
          value={filters.status}
          onChange={(event) => set("status", event.target.value)}
        >
          <option value="">Any status</option>
          {TASK_STATUSES.map((status) => (
            <option key={status} value={status}>
              {TASK_STATUS_LABEL[status]}
            </option>
          ))}
        </select>
      </SelectShell>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-black/35" />
        <input
          type="search"
          aria-label="Search tasks"
          className={cn(INPUT, "h-10 pl-9")}
          placeholder="Search title or T-12"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
    </div>
  );
}

function TaskTable({ tasks }: { tasks: WorkTask[] }) {
  const router = useRouter();

  return (
    <div className={cn(PANEL, "overflow-hidden bg-white")}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead>
            <tr className="border-b border-black/[0.07] font-mono text-[9px] tracking-[0.16em] text-black/45 uppercase">
              <th className="w-20 px-4 py-3 font-medium">#</th>
              <th className="px-3 py-3 font-medium">Title</th>
              <th className="px-3 py-3 font-medium">Project</th>
              <th className="px-3 py-3 font-medium">Person</th>
              <th className="px-3 py-3 font-medium">Date</th>
              <th className="px-3 py-3 font-medium">Week</th>
              <th className="px-4 py-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((task) => (
              <tr
                key={task.id}
                onClick={() => router.push(`/tasks/${task.number}`)}
                className="cursor-pointer border-b border-black/[0.05] transition-colors duration-150 last:border-0 hover:bg-black/[0.025]"
              >
                <td className="px-4 py-3 font-mono text-xs whitespace-nowrap text-black/50">
                  {taskCode(task.number)}
                </td>
                <td className="max-w-[340px] px-3 py-3">
                  <Link
                    href={`/tasks/${task.number}`}
                    onClick={(event) => event.stopPropagation()}
                    className="line-clamp-2 font-medium text-[#14171a] hover:underline"
                  >
                    {task.title}
                  </Link>
                </td>
                <td className="px-3 py-3 whitespace-nowrap">
                  {task.projectId ? (
                    <Link
                      href={`/tasks/projects/${task.projectId}`}
                      onClick={(event) => event.stopPropagation()}
                      className="text-black/70 underline decoration-black/20 underline-offset-2 hover:text-black hover:decoration-black/50"
                    >
                      {task.projectName}
                    </Link>
                  ) : (
                    <span className="text-black/30">—</span>
                  )}
                </td>
                <td className="px-3 py-3 whitespace-nowrap text-black/70">
                  {task.personName ?? <span className="text-black/30">—</span>}
                </td>
                <td className="px-3 py-3 whitespace-nowrap text-black/70">
                  {dayLabel(task.date)}
                </td>
                <td className="px-3 py-3 font-mono text-xs whitespace-nowrap text-black/55">
                  {weekLabel(task.date)}
                </td>
                <td
                  className="px-4 py-2.5"
                  onClick={(event) => event.stopPropagation()}
                >
                  <InlineStatus task={task} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function InlineStatus({ task }: { task: WorkTask }) {
  const router = useRouter();
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [pending, startTransition] = useTransition();

  useEffect(() => setStatus(task.status), [task.status]);

  function change(next: TaskStatus) {
    const before = status;
    setStatus(next);
    startTransition(async () => {
      const result = await setTaskStatus(task.id, next);
      if (!result.ok) {
        setStatus(before);
        toast.error(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="relative inline-flex">
      <select
        aria-label={`Status of ${taskCode(task.number)}`}
        value={status}
        disabled={pending}
        onChange={(event) => change(event.target.value as TaskStatus)}
        className={cn(
          "cursor-pointer appearance-none rounded-full border py-1 pr-7 pl-2.5 text-[11.5px] font-medium outline-none disabled:opacity-60",
          TONE_SOFT[TASK_STATUS_TONE[status]],
        )}
      >
        {TASK_STATUSES.map((option) => (
          <option key={option} value={option}>
            {TASK_STATUS_LABEL[option]}
          </option>
        ))}
      </select>
      <svg
        aria-hidden
        viewBox="0 0 12 12"
        className="pointer-events-none absolute top-1/2 right-2.5 size-2.5 -translate-y-1/2 opacity-60"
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

function NewTaskDialog({
  open,
  onOpenChange,
  people,
  projects: initialProjects,
  today,
  defaults,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  people: WorkPerson[];
  projects: WorkProject[];
  today: string;
  defaults: {
    personId: string | null;
    managerId: string | null;
    projectId: string | null;
  };
}) {
  const router = useRouter();
  const [projects, setProjects] = useState(initialProjects);
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState<string | null>(defaults.projectId);
  const [personId, setPersonId] = useState<string | null>(defaults.personId);
  const [managerId, setManagerId] = useState<string | null>(defaults.managerId);
  const [date, setDate] = useState(today);
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [pending, startTransition] = useTransition();

  useEffect(() => setProjects(initialProjects), [initialProjects]);

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setProjectId(defaults.projectId);
    setPersonId(defaults.personId);
    setManagerId(defaults.managerId);
    setDate(today);
    setStatus("todo");
    // Reset only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function save(keepOpen: boolean) {
    startTransition(async () => {
      const result = await createTask({
        title,
        projectId,
        personId,
        managerId,
        date,
        status,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`${taskCode(result.data.number)} added`);
      router.refresh();
      if (keepOpen) setTitle("");
      else onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New task</DialogTitle>
          <DialogDescription>
            Add the details now or later on the task&apos;s own page.
          </DialogDescription>
        </DialogHeader>

        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (title.trim()) save(false);
          }}
        >
          <Field label="Title" htmlFor="new-task-title">
            <input
              id="new-task-title"
              autoFocus
              className={cn(INPUT, "h-10")}
              placeholder="What needs doing"
              value={title}
              maxLength={200}
              onChange={(event) => setTitle(event.target.value)}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Assigned to" htmlFor="new-task-person">
              <PersonSelect
                id="new-task-person"
                people={people}
                value={personId}
                onChange={setPersonId}
              />
            </Field>
            <Field label="Manager" htmlFor="new-task-manager">
              <PersonSelect
                id="new-task-manager"
                people={people}
                value={managerId}
                onChange={setManagerId}
              />
            </Field>
            <Field label="Project" htmlFor="new-task-project">
              <ProjectSelect
                id="new-task-project"
                projects={projects}
                value={projectId}
                onChange={setProjectId}
                onCreated={(project) =>
                  setProjects((list) =>
                    [...list, project].sort((a, b) =>
                      a.name.localeCompare(b.name),
                    ),
                  )
                }
              />
            </Field>
            <Field label="Date" htmlFor="new-task-date">
              <input
                id="new-task-date"
                type="date"
                className={cn(INPUT, "h-10")}
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
              <p className="mt-1 px-1 text-[11px] text-black/45">
                {date ? weekLabel(date) : ""}
              </p>
            </Field>
            <Field label="Status" htmlFor="new-task-status">
              <StatusSelect
                id="new-task-status"
                value={status}
                onChange={setStatus}
              />
            </Field>
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <button
              type="button"
              className={cn(BUTTON_SECONDARY, "h-10")}
              disabled={pending || !title.trim()}
              onClick={() => save(true)}
            >
              Save and add another
            </button>
            <button
              type="submit"
              className={cn(BUTTON_PRIMARY, "h-10")}
              disabled={pending || !title.trim()}
            >
              {pending ? "Saving…" : "Save task"}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
