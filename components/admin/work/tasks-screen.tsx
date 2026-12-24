"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { ListChecks, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import {
  createTask,
  deleteTask,
  setTaskStatus,
} from "@/app/(admin)/tasks/actions";
import { useCanChange } from "@/components/admin/can-change";
import { EmptyState } from "@/components/admin/empty-state";
import { BackLink } from "@/components/admin/back-link";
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
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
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

export function TasksScreen({
  tasks,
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
  const [creating, setCreating] = useState(false);
  useEffect(rememberList);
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
    <Button
      type="button"
      variant="admin-cta"
      size="admin-lg"
      onClick={() => setCreating(true)}
    >
      <Plus className="size-4" />
      New task
    </Button>
  ) : null;

  return (
    <div className="space-y-4">
      {inProject ? null : (
        <>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-2">
              <BackLink href="/tasks/projects">Projects</BackLink>
              <h1 className="font-display text-foreground text-2xl leading-8 font-semibold tracking-[-0.035em]">
                All tasks
              </h1>
            </div>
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
          people={people}
          canDelete={(task) =>
            viewer.owner || (canChange && task.createdBy === viewer.id)
          }
          inProject={inProject}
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
  today,
  usual,
  filters,
  inProject,
}: {
  people: WorkPerson[];
  projects: WorkProject[];
  today: string;
  usual: DayRange;
  filters: FilterValues;
  inProject: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [search, setSearch] = useState(filters.q);
  const [pending, startTransition] = useTransition();

  function go(change: Record<string, string | null>) {
    const next = new URLSearchParams(window.location.search);
    next.delete("week");
    for (const [name, value] of Object.entries(change)) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    const query = next.toString();
    startTransition(() => {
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

  useEffect(() => {
    if (search === filters.q) return;
    const timer = setTimeout(() => go({ q: search.trim() || null }), 300);
    return () => clearTimeout(timer);
    // go() only reads the current URL; re-running on it would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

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
      <InputGroup className="col-span-2 h-9 sm:w-60 md:h-8 xl:w-72">
        <InputGroupAddon>{pending ? <Spinner /> : <Search />}</InputGroupAddon>
        <InputGroupInput
          type="search"
          value={search}
          maxLength={100}
          placeholder="Search title or T-12"
          aria-label="Search tasks"
          onChange={(event) => setSearch(event.target.value)}
        />
      </InputGroup>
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
            setSearch("");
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

function TaskTable({
  tasks,
  people,
  canDelete,
  inProject,
}: {
  tasks: WorkTask[];
  people: WorkPerson[];
  canDelete: (task: WorkTask) => boolean;
  inProject: boolean;
}) {
  const router = useRouter();
  const [target, setTarget] = useState<WorkTask | null>(null);
  const [deleting, setDeleting] = useState(false);

  function remove() {
    if (!target) return;
    const code = taskCode(target.number);
    setDeleting(true);
    deleteTask(target.id)
      .then((result) => {
        setDeleting(false);
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        setTarget(null);
        toast.success(`${code} deleted`);
        router.refresh();
      })
      .catch(() => {
        setDeleting(false);
        toast.error("The task was not deleted. Try again.");
      });
  }

  return (
    <div className={cn(PANEL, "overflow-hidden bg-white")}>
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
              <th className="w-12 py-3 pr-3">
                <span className="sr-only">Delete</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((task) => (
              <tr
                key={task.id}
                onClick={() => router.push(`/tasks/${task.number}`)}
                className="group cursor-pointer border-b border-black/[0.05] transition-colors duration-150 last:border-0 hover:bg-black/[0.025]"
              >
                <td className="px-4 py-3 font-mono text-xs whitespace-nowrap text-black/55">
                  {taskCode(task.number)}
                </td>
                <td className="max-w-[340px] px-3 py-3">
                  <Link
                    href={`/tasks/${task.number}`}
                    onClick={(event) => event.stopPropagation()}
                    className="text-foreground line-clamp-2 font-medium hover:underline"
                  >
                    {task.title}
                  </Link>
                </td>
                {inProject ? null : (
                  <td className="px-3 py-3 whitespace-nowrap">
                    {task.projectId ? (
                      <Link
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
                      </Link>
                    ) : (
                      <span className="text-black/55">—</span>
                    )}
                  </td>
                )}
                <td className="px-3 py-3 whitespace-nowrap text-black/70">
                  {task.personId && task.personName ? (
                    <PersonName
                      person={
                        people.find(
                          (person) => person.id === task.personId,
                        ) ?? {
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
                <td
                  className="px-4 py-2.5"
                  onClick={(event) => event.stopPropagation()}
                >
                  <InlineStatus task={task} />
                </td>
                <td
                  className="py-2.5 pr-3 text-right"
                  onClick={(event) => event.stopPropagation()}
                >
                  {canDelete(task) ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Delete ${taskCode(task.number)}`}
                      title="Delete task"
                      className="hover:bg-destructive/10 hover:text-destructive text-black/55"
                      onClick={() => setTarget(task)}
                    >
                      <Trash2 />
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ConfirmDialog
        open={target !== null}
        onClose={() => (deleting ? null : setTarget(null))}
        question={
          target ? `Delete ${taskCode(target.number)}?` : "Delete task?"
        }
        note={target?.title}
        confirm="Delete"
        pending={deleting}
        onConfirm={remove}
      />
    </div>
  );
}

function InlineStatus({ task }: { task: WorkTask }) {
  const router = useRouter();
  const canChange = useCanChange();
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
        disabled={pending || !canChange}
        onChange={(event) => change(event.target.value as TaskStatus)}
        className={cn(
          "cursor-pointer appearance-none rounded-full border py-1 pr-7 pl-2.5 text-[11.5px] font-medium outline-none disabled:cursor-default",
          pending && "opacity-60",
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
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [hours, setHours] = useState("");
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
    setPriority("medium");
    setHours("");
    // Reset only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function save(keepOpen: boolean) {
    const expectedHours = readHours(hours);
    if (expectedHours === undefined) {
      toast.error("Expected hours should be a number, like 4 or 1.5.");
      return;
    }
    startTransition(async () => {
      const result = await createTask({
        title,
        projectId,
        personId,
        managerId,
        date,
        status,
        priority,
        expectedHours,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`${taskCode(result.data.number)} added`);
      router.refresh();
      if (keepOpen) {
        setTitle("");
        setHours("");
      } else onOpenChange(false);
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
              className={cn(INPUT, "h-10 md:h-8")}
              placeholder="What needs doing"
              value={title}
              maxLength={200}
              onChange={(event) => setTitle(event.target.value)}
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
                onCreated={(project) =>
                  setProjects((list) =>
                    [...list, project].sort((a, b) =>
                      a.name.localeCompare(b.name),
                    ),
                  )
                }
              />
            </Field>
            <Field label={`Date, ${weekLabel(date)}`}>
              <DatePick look="field" value={date} onChange={setDate} />
            </Field>
            <Field label="Priority">
              <PriorityMenu
                look="field"
                value={priority}
                onChange={setPriority}
              />
            </Field>
            <Field label="Expected hours" htmlFor="new-task-hours">
              <HoursInput
                id="new-task-hours"
                value={hours}
                onChange={setHours}
              />
            </Field>
            <Field label="Status">
              <StatusMenu look="field" value={status} onChange={setStatus} />
            </Field>
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <button
              type="button"
              className={cn(BUTTON_SECONDARY, "h-10 md:h-8")}
              disabled={pending || !title.trim()}
              onClick={() => save(true)}
            >
              Save and add another
            </button>
            <button
              type="submit"
              className={cn(BUTTON_PRIMARY, "h-10 md:h-8")}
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
