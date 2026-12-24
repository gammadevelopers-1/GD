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
import { AheadLink, useAhead } from "@/components/admin/ahead";
import { useCanChange } from "@/components/admin/can-change";
import { EmptyState } from "@/components/admin/empty-state";
import { UnreadCount } from "@/components/admin/nav-count";
import { rememberList } from "@/components/admin/work/came-from";
import { PushPrompt } from "@/components/admin/push-prompt";
import { Choose, ConfirmDialog } from "@/components/admin/sales/controls";
import {
  DateRangePicker,
  same,
  type DayRange,
} from "@/components/admin/work/date-range";
import { PeopleAccounts } from "@/components/admin/work/people-accounts";
import { ProjectLogo } from "@/components/admin/work/project-logo";
import { Field } from "@/components/admin/work/fields";
import {
  DatePick,
  HoursInput,
  PersonName,
  PersonPick,
  PriorityMark,
  PriorityMenu,
  ProjectPick,
  StatusMenu,
} from "@/components/admin/work/pickers";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  INPUT,
  PANEL,
  TONE_SOFT,
} from "@/lib/admin-ui";
import { useSearchScope } from "@/lib/hooks/use-search-scope";
import { useTaskChanges } from "@/lib/hooks/use-task-changes";
import { cn } from "@/lib/utils";
import { readTaskFilters } from "@/lib/work/filters";
import {
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  TASK_STATUS_TONE,
  dayLabel,
  readHours,
  taskCode,
  weekLabel,
  type Account,
  type TaskPriority,
  type TaskStatus,
  type WorkPerson,
  type WorkProject,
  type WorkTask,
} from "@/lib/work/tasks";

type FilterValues = {
  range: DayRange;
  person: string;
  project: string;
  status: string;
  q: string;
};

type FormState = { key: number; task?: WorkTask; start: TaskStart };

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
    (!project || task.projectId === project) &&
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
  accounts,
  usual,
  inProject = false,
}: {
  tasks: WorkTask[];
  // New chat messages by task id.
  unread: Record<string, number>;
  people: WorkPerson[];
  projects: WorkProject[];
  me: string | null;
  viewer: { id: string; owner: boolean };
  accounts: Account[] | null;
  today: string;
  usual: DayRange;
  filters: FilterValues;
  inProject?: boolean;
}) {
  const router = useRouter();
  const [form, setForm] = useState<FormState | null>(null);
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
      projectId: filters.project || null,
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
      toast.success(`${taskCode(task.number)} saved`);
      if (result.data.left) router.refresh();
      return;
    }
    const draft: WorkTask = {
      ...patch,
      id: crypto.randomUUID(),
      number: 0,
      videoUrl: null,
      links: "",
      linkTitles: {},
      createdBy: viewer.id,
      updatedAt: "",
    };
    const result = await run({ kind: "add", task: draft }, () =>
      createTask(input),
    );
    if (result?.ok) toast.success(`${taskCode(result.data.number)} added`);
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
    if (result?.ok) toast.success(`${taskCode(task.number)} deleted`);
    else toast.error(result?.error ?? "The task was not deleted. Try again.");
  }

  const done = tasks.filter((task) => task.status === "done").length;
  const filtered =
    filters.range !== null ||
    Boolean(
      filters.person ||
      (filters.project && !inProject) ||
      filters.status ||
      filters.q,
    );
  const canChange = useCanChange();
  const addButton = canChange ? (
    <Button type="button" variant="admin-cta" size="admin-lg" onClick={newTask}>
      <Plus className="size-4" />
      New task
    </Button>
  ) : null;

  return (
    <div className="space-y-4">
      {inProject ? null : (
        <>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <h1 className="font-display text-foreground text-2xl leading-8 font-semibold tracking-[-0.035em]">
              All tasks
            </h1>
            <div className="flex gap-2">
              {accounts ? (
                <PeopleAccounts people={people} accounts={accounts} />
              ) : null}
              {addButton}
            </div>
          </div>

          <div data-sales className="*:mb-0 empty:hidden">
            <PushPrompt place="page" />
          </div>
        </>
      )}

      <Filters
        people={people}
        projects={projects}
        today={today}
        usual={usual}
        filters={filters}
        inProject={inProject}
        pending={loading}
        start={startLoading}
      />

      <div className="flex items-end justify-between gap-3">
        <p className="px-1 text-xs text-black/55">
          {tasks.length === 1 ? "1 task" : `${tasks.length} tasks`}
          {tasks.length ? ` · ${done} done` : ""}
        </p>
        {inProject ? addButton : null}
      </div>

      {tasks.length ? (
        <TaskTable
          tasks={tasks}
          unread={unread}
          people={people}
          canDelete={(task) =>
            viewer.owner || (canChange && task.createdBy === viewer.id)
          }
          inProject={inProject}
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
                  ? "Add the first one with New task."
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
  projects,
  today,
  usual,
  filters: loaded,
  inProject,
  pending,
  start,
}: {
  people: WorkPerson[];
  projects: WorkProject[];
  today: string;
  usual: DayRange;
  filters: FilterValues;
  inProject: boolean;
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
          ...readTaskFilters(
            Object.fromEntries(new URLSearchParams(picked)),
            usual,
          ),
          ...(inProject ? { project: loaded.project } : null),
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
    const plain = same(range, usual);
    go({
      dates: range || plain ? null : "all",
      from: range && !plain ? range.from : null,
      to: range && !plain ? range.to : null,
    });
  }

  useSearchScope({
    label: inProject
      ? (projects.find((item) => item.id === filters.project)?.name ??
        "this project")
      : "Tasks",
    placeholder: "Title or T-12",
    value: loaded.q,
    busy: pending,
    search: (text) => go({ q: text || null }),
  });

  const active =
    !same(filters.range, usual) ||
    Boolean(
      filters.person ||
      (filters.project && !inProject) ||
      filters.status ||
      filters.q,
    );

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
      {inProject ? null : (
        <Choose
          label="Project"
          className="sm:w-auto"
          value={filters.project}
          onChange={(project) => go({ project: project || null })}
          options={[
            { value: "", label: "All projects" },
            ...projects.map((project) => ({
              value: project.id,
              label: project.name,
            })),
          ]}
        />
      )}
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
            go({
              dates: null,
              from: null,
              to: null,
              person: null,
              project: null,
              status: null,
              q: null,
            });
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
    .then(() => toast.success(`Link to ${taskCode(task.number)} copied`))
    .catch(() => toast.error("Could not copy the link"));
}

function TaskTable({
  tasks,
  unread,
  people,
  canDelete,
  inProject,
  loading,
  onEdit,
  onStatus,
  onRemove,
}: {
  tasks: WorkTask[];
  unread: Record<string, number>;
  people: WorkPerson[];
  canDelete: (task: WorkTask) => boolean;
  inProject: boolean;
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
        <table className="w-full min-w-[1060px] text-left text-sm">
          <thead>
            <tr className="border-b border-black/[0.07] font-mono text-[9px] tracking-[0.16em] text-black/55 uppercase">
              <th className="w-20 px-4 py-3 font-medium">#</th>
              <th className="min-w-52 px-3 py-3 font-medium">Title</th>
              {inProject ? null : (
                <th className="px-3 py-3 font-medium">Project</th>
              )}
              <th className="px-3 py-3 font-medium">Person</th>
              <th className="px-3 py-3 font-medium">Priority</th>
              <th className="px-3 py-3 font-medium whitespace-nowrap">
                Expected hours
              </th>
              <th className="px-3 py-3 font-medium">Date</th>
              <th className="px-3 py-3 font-medium">Week</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="w-28 py-3 pr-3">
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
                inProject={inProject}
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
        question={
          target ? `Delete ${taskCode(target.number)}?` : "Delete task?"
        }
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
  inProject,
  onEdit,
  onStatus,
  onDelete,
}: {
  task: WorkTask;
  unread: number;
  person?: WorkPerson;
  canDelete: boolean;
  inProject: boolean;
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
        {adding ? "New" : taskCode(task.number)}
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
      {inProject ? null : (
        <td className="px-3 py-3 whitespace-nowrap">
          {task.projectId ? (
            <AheadLink
              href={`/tasks/projects/${task.projectId}`}
              onClick={(event) => event.stopPropagation()}
              className="group/project inline-flex items-center gap-1.5 text-black/70 hover:text-black"
            >
              <ProjectLogo
                name={task.projectName ?? ""}
                logo={task.projectLogo}
                logoDark={task.projectLogoDark}
                size="sm"
              />
              <span className="underline decoration-black/20 underline-offset-2 group-hover/project:decoration-black/50">
                {task.projectName}
              </span>
            </AheadLink>
          ) : (
            <span className="text-black/55">—</span>
          )}
        </td>
      )}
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
        <div className="flex justify-end">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Copy link to ${taskCode(task.number)}`}
            title="Copy link"
            className="text-black/55"
            onClick={() => copyLink(task)}
          >
            <Link2 />
          </Button>
          {canChange ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Edit ${taskCode(task.number)}`}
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
              variant="ghost"
              size="icon-sm"
              aria-label={`Delete ${taskCode(task.number)}`}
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
        aria-label={`Status of ${taskCode(task.number)}`}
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

type TaskStart = Pick<
  WorkTask,
  | "title"
  | "description"
  | "projectId"
  | "personId"
  | "managerId"
  | "date"
  | "status"
  | "priority"
  | "expectedHours"
>;

type SaveTask = (
  input: TaskInput & TaskStart,
  projects: WorkProject[],
  task?: WorkTask,
) => void;

function TaskDialog({
  open,
  onOpenChange,
  form,
  ...rest
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  people: WorkPerson[];
  projects: WorkProject[];
  // Has a task when changing one.
  form: FormState | null;
  onSave: SaveTask;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {form?.task ? `Edit ${taskCode(form.task.number)}` : "New task"}
          </DialogTitle>
          <DialogDescription>
            Files, links, keys and the chat are on the task&apos;s own page.
          </DialogDescription>
        </DialogHeader>
        {form ? (
          <TaskForm
            {...rest}
            key={form.key}
            task={form.task}
            start={form.start}
            onDone={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function TaskForm({
  people,
  projects: known,
  task,
  start,
  onSave,
  onDone,
}: {
  people: WorkPerson[];
  projects: WorkProject[];
  task?: WorkTask;
  start: TaskStart;
  onSave: SaveTask;
  onDone: () => void;
}) {
  const [made, setMade] = useState<WorkProject[]>([]);
  const projects = [
    ...known,
    ...made.filter((item) => !known.some(({ id }) => id === item.id)),
  ].sort((a, b) => a.name.localeCompare(b.name));
  const [title, setTitle] = useState(start.title);
  const [description, setDescription] = useState(start.description);
  const [projectId, setProjectId] = useState(start.projectId);
  const [personId, setPersonId] = useState(start.personId);
  const [managerId, setManagerId] = useState(start.managerId);
  const [date, setDate] = useState(start.date);
  const [status, setStatus] = useState<TaskStatus>(start.status);
  const [priority, setPriority] = useState<TaskPriority>(start.priority);
  const [hours, setHours] = useState(
    start.expectedHours === null ? "" : String(start.expectedHours),
  );

  function save(keepOpen: boolean) {
    const expectedHours = readHours(hours);
    if (expectedHours === undefined) {
      toast.error("Expected hours should be a number, like 4 or 1.5.");
      return;
    }
    const input = {
      title,
      description,
      projectId,
      personId,
      managerId,
      date,
      status,
      priority,
      expectedHours,
    };
    onSave(input, projects, task);
    if (keepOpen) {
      setTitle("");
      setDescription("");
      setHours("");
    } else onDone();
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (title.trim()) save(false);
      }}
    >
      <Field label="Title" htmlFor="task-title">
        <input
          id="task-title"
          autoFocus
          className={cn(INPUT, "h-10 md:h-8")}
          placeholder="What needs doing"
          value={title}
          maxLength={200}
          onChange={(event) => setTitle(event.target.value)}
        />
      </Field>

      <Field label="Description" htmlFor="task-description">
        <textarea
          id="task-description"
          rows={3}
          className={cn(INPUT, "max-h-48 resize-y py-2 leading-5")}
          placeholder="What done looks like"
          value={description}
          maxLength={20000}
          onChange={(event) => setDescription(event.target.value)}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Assigned to">
          <PersonPick
            look="field"
            label="Assigned to"
            people={people}
            value={personId}
            onChange={setPersonId}
          />
        </Field>
        <Field label="Manager">
          <PersonPick
            look="field"
            label="Manager"
            people={people}
            value={managerId}
            onChange={setManagerId}
          />
        </Field>
        <Field label="Project">
          <ProjectPick
            look="field"
            projects={projects}
            value={projectId}
            onChange={setProjectId}
            onCreated={(project) => setMade((list) => [...list, project])}
          />
        </Field>
        <Field label={`Date, ${weekLabel(date)}`}>
          <DatePick look="field" value={date} onChange={setDate} />
        </Field>
        <Field label="Priority">
          <PriorityMenu look="field" value={priority} onChange={setPriority} />
        </Field>
        <Field label="Expected hours" htmlFor="task-hours">
          <HoursInput id="task-hours" value={hours} onChange={setHours} />
        </Field>
        <Field label="Status">
          <StatusMenu look="field" value={status} onChange={setStatus} />
        </Field>
      </div>

      <DialogFooter className="gap-2 sm:gap-2">
        {task ? (
          <button
            type="button"
            className={cn(BUTTON_SECONDARY, "h-10 md:h-8")}
            onClick={onDone}
          >
            Cancel
          </button>
        ) : (
          <button
            type="button"
            className={cn(BUTTON_SECONDARY, "h-10 md:h-8")}
            disabled={!title.trim()}
            onClick={() => save(true)}
          >
            Save and add another
          </button>
        )}
        <button
          type="submit"
          className={cn(BUTTON_PRIMARY, "h-10 md:h-8")}
          disabled={!title.trim()}
        >
          Save task
        </button>
      </DialogFooter>
    </form>
  );
}
