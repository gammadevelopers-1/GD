"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  useEffect,
  useOptimistic,
  useState,
  useTransition,
  type TransitionStartFunction,
} from "react";
import { Link2, ListChecks, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import {
  createTask,
  deleteTask,
  setTaskStatus,
  updateTask,
  type TaskInput,
} from "@/app/(admin)/tasks/actions";
import { useAhead } from "@/components/admin/ahead";
import { useCanChange } from "@/components/admin/can-change";
import { EmptyState } from "@/components/admin/empty-state";
import { IconTool } from "@/components/admin/icon-tool";
import { UnreadCount } from "@/components/admin/nav-count";
import { rememberList } from "@/components/admin/work/came-from";
import { Choose, ConfirmDialog } from "@/components/admin/sales/controls";
import {
  DateRangePicker,
  type DayRange,
} from "@/components/admin/work/date-range";
import {
  TaskDialog,
  type TaskFormState,
  type TaskStart,
} from "@/components/admin/work/task-dialog";
import { ProjectHeader } from "@/components/admin/work/project-header";
import { PersonName, PriorityMark } from "@/components/admin/work/pickers";
import { Button } from "@/components/ui/button";
import { PANEL, TONE_SOFT } from "@/lib/admin-ui";
import { useSearchScope } from "@/lib/hooks/use-search-scope";
import { useTaskChanges } from "@/lib/hooks/use-task-changes";
import { cn } from "@/lib/utils";
import { readTaskFilters } from "@/lib/work/filters";
import {
  NO_PROJECT,
  NO_PROJECT_CODE,
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  TASK_STATUS_TONE,
  dayLabel,
  weekLabel,
  type TaskStatus,
  type WorkPerson,
  type WorkProject,
  type WorkTask,
} from "@/lib/work/tasks";

type FilterValues = {
  range: DayRange;
  person: string;
  // The project of this page, or NO_PROJECT.
  project: string;
  status: string;
  q: string;
};

// A task as the list shows it, before the server has answered.
function preview(
  input: TaskInput,
  people: WorkPerson[],
  projects: WorkProject[],
) {
  const project = projects.find((item) => item.id === input.projectId);
  const nameOf = (id?: string | null) =>
    people.find((person) => person.id === id)?.name ?? null;
  return {
    title: input.title.trim(),
    description: input.description ?? "",
    projectId: input.projectId,
    projectName: project?.name ?? null,
    projectLogo: project?.logo ?? null,
    projectLogoDark: project?.logoDark ?? null,
    personId: input.personId,
    personName: nameOf(input.personId),
    managerId: input.managerId ?? null,
    managerName: nameOf(input.managerId),
    date: input.date,
    status: input.status,
    priority: input.priority,
    expectedHours: input.expectedHours,
  };
}

// The server leaves out what the filters do not match, so the list does too.
function fits(task: WorkTask, filters: FilterValues) {
  const { range, person, project, status } = filters;
  return (
    (!range || (task.date >= range.from && task.date <= range.to)) &&
    (!person || task.personId === person) &&
    (task.projectId ?? NO_PROJECT) === project &&
    (!status || task.status === status)
  );
}

export function TasksScreen({
  tasks: saved,
  unread,
  people,
  projects,
  today,
  filters,
  me,
  viewer,
  header,
}: {
  tasks: WorkTask[];
  // New chat messages by task id.
  unread: Record<string, number>;
  people: WorkPerson[];
  projects: WorkProject[];
  me: string | null;
  viewer: { id: string; owner: boolean };
  today: string;
  filters: FilterValues;
  // null on the page of tasks without a project.
  header: Omit<
    React.ComponentProps<typeof ProjectHeader>,
    "action" | "stats"
  > | null;
}) {
  const router = useRouter();
  const [form, setForm] = useState<TaskFormState | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [loading, startLoading] = useTransition();
  const { tasks: changed, run } = useTaskChanges(saved);
  const tasks = changed.filter((task) => fits(task, filters));
  useEffect(rememberList);

  function openForm(start: TaskStart, task?: WorkTask) {
    setForm((last) => ({ key: (last?.key ?? 0) + 1, task, start }));
    setFormOpen(true);
  }

  const newTask = () =>
    openForm({
      title: "",
      description: "",
      projectId: filters.project === NO_PROJECT ? null : filters.project,
      personId: filters.person || null,
      managerId: me,
      date: today,
      status: "todo",
      priority: "medium",
      expectedHours: null,
    });

  function failed(
    error: string | undefined,
    start: TaskStart,
    task?: WorkTask,
  ) {
    toast.error(error ?? "The task was not saved. Try again.", {
      duration: Infinity,
      closeButton: true,
      action: { label: "Open it again", onClick: () => openForm(start, task) },
    });
  }

  async function saveTask(
    input: TaskInput & TaskStart,
    known: WorkProject[],
    task?: WorkTask,
  ) {
    const patch = preview(input, people, known);
    if (task) {
      const result = await run({ kind: "edit", task, patch }, () =>
        updateTask(task.id, input),
      );
      if (!result?.ok) return failed(result?.error, input, task);
      toast.success(`${task.code} saved`);
      if (result.data.left) router.refresh();
      return;
    }
    const draft: WorkTask = {
      ...patch,
      id: crypto.randomUUID(),
      number: 0,
      code: "New",
      videoUrl: null,
      links: "",
      linkTitles: {},
      createdBy: viewer.id,
      updatedAt: "",
    };
    const result = await run({ kind: "add", task: draft }, () =>
      createTask(input),
    );
    if (result?.ok) toast.success(`${result.data.code} added`);
    else failed(result?.error, input);
  }

  async function changeStatus(task: WorkTask, status: TaskStatus) {
    const result = await run({ kind: "edit", task, patch: { status } }, () =>
      setTaskStatus(task.id, status),
    );
    if (!result?.ok)
      toast.error(result?.error ?? "The status was not saved. Try again.");
  }

  async function removeTask(task: WorkTask) {
    const result = await run({ kind: "remove", task }, () =>
      deleteTask(task.id),
    );
    if (result?.ok) toast.success(`${task.code} deleted`);
    else toast.error(result?.error ?? "The task was not deleted. Try again.");
  }

  const done = tasks.filter((task) => task.status === "done").length;
  const filtered =
    filters.range !== null ||
    Boolean(filters.person || filters.status || filters.q);
  const canChange = useCanChange();
  const stats = `${tasks.length === 1 ? "1 task" : `${tasks.length} tasks`}, ${done} done`;
  const addButton = canChange ? (
    <IconTool
      label="New task"
      variant="admin-cta"
      className="px-0 text-white hover:text-white"
      onClick={newTask}
    >
      <Plus className="size-4" />
    </IconTool>
  ) : null;

  return (
    <div className="space-y-4">
      {header ? (
        <ProjectHeader {...header} stats={stats} action={addButton} />
      ) : (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-foreground text-2xl leading-7 font-semibold tracking-[-0.035em]">
              No project
            </h1>
            <p className="text-muted-foreground mt-0.5 text-[13px] tabular-nums">
              {stats}
            </p>
          </div>
          {addButton}
        </div>
      )}

      <Filters
        people={people}
        today={today}
        filters={filters}
        place={header?.project.name ?? "No project"}
        code={header?.project.code ?? NO_PROJECT_CODE}
        pending={loading}
        start={startLoading}
      />

      {tasks.length ? (
        <TaskTable
          tasks={tasks}
          unread={unread}
          people={people}
          canDelete={(task) =>
            viewer.owner || (canChange && task.createdBy === viewer.id)
          }
          loading={loading}
          onEdit={(task) => openForm(task, task)}
          onStatus={changeStatus}
          onRemove={removeTask}
        />
      ) : (
        <EmptyState
          icon={ListChecks}
          title={filtered ? "No tasks match" : "No tasks yet"}
          description={
            filtered
              ? "Try other dates, person or status."
              : !me && !viewer.owner
                ? "You see your own tasks here. Your account is not linked to a name yet, ask the Super Admin."
                : canChange
                  ? "Add the first one with the plus."
                  : "Tasks show here once someone adds them."
          }
        />
      )}

      <TaskDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        people={people}
        projects={projects}
        form={form}
        onSave={saveTask}
      />
    </div>
  );
}

function Filters({
  people,
  today,
  filters: loaded,
  place,
  code,
  pending,
  start,
}: {
  people: WorkPerson[];
  today: string;
  filters: FilterValues;
  // What the search in the top bar searches.
  place: string;
  code: string;
  pending: boolean;
  start: TransitionStartFunction;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const current = useSearchParams().toString();
  // What was just picked, before its tasks are here.
  const [picked, pick] = useOptimistic(current);
  const filters: FilterValues =
    picked === current
      ? loaded
      : {
          ...readTaskFilters(Object.fromEntries(new URLSearchParams(picked))),
          project: loaded.project,
        };

  function go(change: Record<string, string | null>) {
    const next = new URLSearchParams(picked);
    next.delete("week");
    for (const [name, value] of Object.entries(change)) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    const query = next.toString();
    start(() => {
      pick(query);
      router.replace(query ? `${pathname}?${query}` : pathname, {
        scroll: false,
      });
    });
  }

  function setRange(range: DayRange) {
    go({ from: range?.from ?? null, to: range?.to ?? null });
  }

  useSearchScope({
    label: place,
    placeholder: `Title or ${code}-12`,
    value: loaded.q,
    busy: pending,
    search: (text) => go({ q: text || null }),
  });

  const active =
    filters.range !== null ||
    Boolean(filters.person || filters.status || filters.q);

  return (
    <section
      data-sales
      aria-label="Filters"
      aria-busy={pending}
      className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center"
    >
      <DateRangePicker
        className="col-span-2 h-9 sm:w-auto md:h-8"
        range={filters.range}
        today={today}
        onChange={setRange}
      />
      <Choose
        label="Person"
        className="sm:w-auto"
        value={filters.person}
        onChange={(person) => go({ person: person || null })}
        options={[
          { value: "", label: "Everyone" },
          ...people.map((person) => ({
            value: person.id,
            label: <PersonName person={person} />,
          })),
        ]}
      />
      <Choose
        label="Status"
        className="sm:w-auto"
        value={filters.status}
        onChange={(status) => go({ status: status || null })}
        options={[
          { value: "", label: "Any status" },
          ...TASK_STATUSES.map((status) => ({
            value: status,
            label: TASK_STATUS_LABEL[status],
          })),
        ]}
      />
      {active ? (
        <Button
          type="button"
          variant="ghost"
          size="lg"
          className="max-sm:justify-self-start"
          onClick={() => {
            go({ from: null, to: null, person: null, status: null, q: null });
          }}
        >
          <X className="size-3.5" />
          Clear
        </Button>
      ) : null}
    </section>
  );
}

function copyLink(task: WorkTask) {
  navigator.clipboard
    .writeText(`${window.location.origin}/tasks/${task.number}`)
    .then(() => toast.success(`Link to ${task.code} copied`))
    .catch(() => toast.error("Could not copy the link"));
}

function TaskTable({
  tasks,
  unread,
  people,
  canDelete,
  loading,
  onEdit,
  onStatus,
  onRemove,
}: {
  tasks: WorkTask[];
  unread: Record<string, number>;
  people: WorkPerson[];
  canDelete: (task: WorkTask) => boolean;
  loading: boolean;
  onEdit: (task: WorkTask) => void;
  onStatus: (task: WorkTask, status: TaskStatus) => void;
  onRemove: (task: WorkTask) => void;
}) {
  const [target, setTarget] = useState<WorkTask | null>(null);

  return (
    <div
      className={cn(
        PANEL,
        "overflow-hidden bg-white transition-opacity duration-150",
        loading && "opacity-50",
      )}
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] text-left text-sm">
          <thead>
            <tr className="border-b border-black/[0.07] font-mono text-[9px] tracking-[0.16em] text-black/55 uppercase">
              <th className="w-20 px-4 py-3 font-medium">#</th>
              <th className="min-w-52 px-3 py-3 font-medium">Title</th>
              <th className="px-3 py-3 font-medium">Person</th>
              <th className="px-3 py-3 font-medium">Priority</th>
              <th className="w-24 px-3 py-3 font-medium">Expected hours</th>
              <th className="px-3 py-3 font-medium">Date</th>
              <th className="px-3 py-3 font-medium">Week</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="w-32 py-3 pr-3">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                unread={unread[task.id] ?? 0}
                person={people.find((person) => person.id === task.personId)}
                canDelete={canDelete(task)}
                onEdit={onEdit}
                onStatus={onStatus}
                onDelete={setTarget}
              />
            ))}
          </tbody>
        </table>
      </div>
      <ConfirmDialog
        open={target !== null}
        onClose={() => setTarget(null)}
        question={target ? `Delete ${target.code}?` : "Delete task?"}
        note={target?.title}
        confirm="Delete"
        onConfirm={() => {
          if (target) onRemove(target);
          setTarget(null);
        }}
      />
    </div>
  );
}

function TaskRow({
  task,
  unread,
  person,
  canDelete,
  onEdit,
  onStatus,
  onDelete,
}: {
  task: WorkTask;
  unread: number;
  person?: WorkPerson;
  canDelete: boolean;
  onEdit: (task: WorkTask) => void;
  onStatus: (task: WorkTask, status: TaskStatus) => void;
  onDelete: (task: WorkTask) => void;
}) {
  const router = useRouter();
  const canChange = useCanChange();
  const href = `/tasks/${task.number}`;
  const { prefetch, opening, ...hover } = useAhead(href);
  // It gets its number from the server.
  const adding = task.number === 0;

  return (
    <tr
      aria-busy={adding}
      onPointerEnter={hover.onPointerEnter}
      onPointerLeave={hover.onPointerLeave}
      onTouchStart={hover.onTouchStart}
      onClick={() => {
        opening();
        router.push(href);
      }}
      className={cn(
        "group cursor-pointer border-b border-black/[0.05] transition-colors duration-150 last:border-0 hover:bg-black/[0.025]",
        adding && "pointer-events-none opacity-60",
      )}
    >
      <td className="px-4 py-3 font-mono text-xs whitespace-nowrap text-black/55">
        {task.code}
      </td>
      <td className="max-w-[340px] px-3 py-3">
        <div className="flex items-center gap-2">
          <Link
            href={href}
            prefetch={adding ? false : prefetch}
            onClick={(event) => {
              event.stopPropagation();
              opening();
            }}
            className="text-foreground line-clamp-2 font-medium hover:underline"
          >
            {task.title}
          </Link>
          <UnreadCount count={unread} className="shrink-0" />
        </div>
      </td>
      <td className="px-3 py-3 whitespace-nowrap text-black/70">
        {task.personId && task.personName ? (
          <PersonName
            person={
              person ?? {
                id: task.personId,
                name: task.personName,
                profileId: null,
              }
            }
          />
        ) : (
          <span className="text-black/55">No one</span>
        )}
      </td>
      <td className="px-3 py-3 text-black/70">
        <PriorityMark priority={task.priority} />
      </td>
      <td className="px-3 py-3 whitespace-nowrap text-black/70 tabular-nums">
        {task.expectedHours === null ? (
          <span className="text-black/55">Not set</span>
        ) : (
          `${task.expectedHours}h`
        )}
      </td>
      <td className="px-3 py-3 whitespace-nowrap text-black/70">
        {dayLabel(task.date)}
      </td>
      <td className="px-3 py-3 font-mono text-xs whitespace-nowrap text-black/55">
        {weekLabel(task.date)}
      </td>
      <td className="px-4 py-2.5" onClick={(event) => event.stopPropagation()}>
        <InlineStatus task={task} onChange={onStatus} />
      </td>
      <td
        className="py-2.5 pr-3 text-right"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex justify-end gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label={`Copy link to ${task.code}`}
            title="Copy link"
            className="text-black/55"
            onClick={() => copyLink(task)}
          >
            <Link2 />
          </Button>
          {canChange ? (
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label={`Edit ${task.code}`}
              title="Edit task"
              className="text-black/55"
              onClick={() => onEdit(task)}
            >
              <Pencil />
            </Button>
          ) : null}
          {canDelete ? (
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label={`Delete ${task.code}`}
              title="Delete task"
              className="hover:bg-destructive/10 hover:text-destructive text-black/55"
              onClick={() => onDelete(task)}
            >
              <Trash2 />
            </Button>
          ) : null}
        </div>
      </td>
    </tr>
  );
}

function InlineStatus({
  task,
  onChange,
}: {
  task: WorkTask;
  onChange: (task: WorkTask, status: TaskStatus) => void;
}) {
  const canChange = useCanChange();
  const { status } = task;

  return (
    <div className="relative inline-flex">
      <select
        aria-label={`Status of ${task.code}`}
        value={status}
        disabled={!canChange}
        onChange={(event) => onChange(task, event.target.value as TaskStatus)}
        className={cn(
          "cursor-pointer appearance-none rounded-full border py-1 pr-7 pl-2.5 text-[11.5px] font-medium outline-none disabled:cursor-default",
          !canChange && "pr-2.5",
          TONE_SOFT[TASK_STATUS_TONE[status]],
        )}
      >
        {TASK_STATUSES.map((option) => (
          <option key={option} value={option}>
            {TASK_STATUS_LABEL[option]}
          </option>
        ))}
      </select>
      {canChange ? (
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
      ) : null}
    </div>
  );
}
