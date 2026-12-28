"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Check, Eye, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { deleteTask, updateTask } from "@/app/(admin)/tasks/actions";
import { BackLink } from "@/components/admin/back-link";
import { useCanChange } from "@/components/admin/can-change";
import { PageScope } from "@/components/admin/page-scope";
import { ConfirmDialog } from "@/components/admin/sales/controls";
import { useCameFrom } from "@/components/admin/work/came-from";
import {
  TaskDialog,
  type TaskFormState,
  type TaskStart,
} from "@/components/admin/work/task-dialog";
import { TaskChat, type ChatMember } from "@/components/admin/work/task-chat";
import { TaskResources } from "@/components/admin/work/task-resources";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { FULL_BLEED, RAISED, TONE_SOFT } from "@/lib/admin-ui";
import type { SearchScope } from "@/lib/hooks/use-search-scope";
import { cn } from "@/lib/utils";
import type { TaskFile, TaskKey } from "@/lib/work/resources";
import {
  TASK_STATUS_LABEL,
  TASK_STATUS_TONE,
  taskCode,
  type TaskMessage,
  type TaskPriority,
  type TaskStatus,
  type WorkPerson,
  type WorkProject,
  type WorkTask,
} from "@/lib/work/tasks";

type Draft = {
  title: string;
  projectId: string | null;
  personId: string | null;
  managerId: string | null;
  extraIds: string[];
  date: string;
  status: TaskStatus;
  priority: TaskPriority;
  expectedHours: number | null;
  description: string;
  videoUrl: string;
  links: string;
  linkTitles: Record<string, string>;
};

type SaveState = "idle" | "saving" | "saved" | "failed";

const TYPING_PAUSE = 800;

function draftOf(task: WorkTask, extraIds: string[]): Draft {
  return {
    title: task.title,
    projectId: task.projectId,
    personId: task.personId,
    managerId: task.managerId,
    extraIds,
    date: task.date,
    status: task.status,
    priority: task.priority,
    expectedHours: task.expectedHours,
    description: task.description,
    videoUrl: task.videoUrl ?? "",
    links: task.links,
    linkTitles: task.linkTitles,
  };
}

const peopleKey = (draft: Draft) =>
  [draft.personId, draft.managerId, ...draft.extraIds].join(",");

const SEARCH_MODES = [
  { value: "details", label: "Resources" },
  { value: "chat", label: "Chat" },
];

export function TaskEditor({
  task,
  extraIds,
  people,
  projects: initialProjects,
  canDelete,
  files,
  keys,
  chat,
}: {
  task: WorkTask;
  extraIds: string[];
  people: WorkPerson[];
  projects: WorkProject[];
  canDelete: boolean;
  files: TaskFile[];
  keys: TaskKey[] | null;
  chat: {
    me: string;
    onTask: boolean;
    linked: boolean;
    owner: boolean;
    messages: TaskMessage[];
  };
}) {
  const router = useRouter();
  const [made, setMade] = useState<WorkProject[]>([]);
  const [draft, setDraft] = useState<Draft>(() => draftOf(task, extraIds));
  const [saved, setSaved] = useState<Draft>(() => draftOf(task, extraIds));
  const [state, setState] = useState<SaveState>("idle");
  const [retry, setRetry] = useState(0);
  const [view, setView] = useState<"details" | "chat">("details");
  // The top bar searches the same part that is open on a phone.
  const [search, setSearch] = useState("");
  const inChat = view === "chat" && chat.onTask;
  const scope: SearchScope = {
    label: inChat ? "Chat" : "Resources",
    placeholder: inChat ? "Search messages" : "Search files, links, keys",
    value: search,
    search: setSearch,
    modes: chat.onTask ? SEARCH_MODES : undefined,
    mode: view,
    setMode: (next) => setView(next === "chat" ? "chat" : "details"),
  };
  const canChange = useCanChange();
  const [form, setForm] = useState<TaskFormState | null>(null);
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [seen, setSeen] = useState({ task, extraIds });
  const wait = useRef(TYPING_PAUSE);
  const busy = useRef(false);

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  if (seen.task !== task || seen.extraIds !== extraIds) {
    setSeen({ task, extraIds });
    if (!dirty) {
      const fresh = draftOf(task, extraIds);
      setSaved(fresh);
      setDraft(fresh);
    }
  }

  const projects = useMemo(
    () =>
      [
        ...initialProjects,
        ...made.filter(
          (item) => !initialProjects.some((known) => known.id === item.id),
        ),
      ].sort((a, b) => a.name.localeCompare(b.name)),
    [initialProjects, made],
  );
  const home = projects.find((item) => item.id === saved.projectId);
  const cameFrom = useCameFrom();
  const lists = [
    home
      ? { href: `/tasks/projects/${home.id}`, label: home.name }
      : { href: "/tasks", label: "No project" },
    { href: "/dashboard", label: "Dashboard" },
  ];
  const list = lists.find((item) => cameFrom?.split("?")[0] === item.href);
  const back = list && cameFrom ? { ...list, href: cameFrom } : lists[0];

  const ready =
    dirty &&
    draft.title.trim() !== "" &&
    /^\d{4}-\d{2}-\d{2}$/.test(draft.date);

  useEffect(() => {
    if (!ready) return;
    const snapshot = draft;
    const before = saved;
    const timer = window.setTimeout(async () => {
      if (busy.current) return;
      busy.current = true;
      setState("saving");
      const result = await updateTask(task.id, {
        ...snapshot,
        videoUrl: snapshot.videoUrl.trim() || null,
      }).catch(() => ({
        ok: false as const,
        error: "Not saved. Check your internet and try again.",
      }));
      busy.current = false;
      if (!result.ok) {
        setState("failed");
        toast.error(result.error);
        return;
      }
      setSaved(snapshot);
      setState("saved");
      if (result.data.left) {
        toast.success(`You left ${taskCode(task.number)}`);
        router.push("/tasks/projects");
        return;
      }
      if (peopleKey(before) !== peopleKey(snapshot)) router.refresh();
    }, wait.current);
    wait.current = TYPING_PAUSE;
    return () => window.clearTimeout(timer);
  }, [ready, draft, saved, retry, task.id, task.number, router]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function change<K extends keyof Draft>(key: K, value: Draft[K], now = false) {
    if (now) wait.current = 0;
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function edit() {
    setForm((last) => ({ key: (last?.key ?? 0) + 1, task, start: draft }));
    setEditing(true);
  }

  function remove() {
    setDeleting(true);
    deleteTask(task.id)
      .then((result) => {
        if (!result.ok) {
          setDeleting(false);
          toast.error(result.error);
          return;
        }
        toast.success(`${taskCode(task.number)} deleted`);
        router.push(back.href);
      })
      .catch(() => {
        setDeleting(false);
        toast.error("The task was not deleted. Try again.");
      });
  }

  const byId = new Map(people.map((person) => [person.id, person]));
  const members: ChatMember[] = [];
  const addMember = (id: string | null, role: string | null) => {
    const person = id ? byId.get(id) : null;
    if (!person || members.some((member) => member.id === person.id)) return;
    members.push({
      id: person.id,
      name: person.name,
      role,
      linked: Boolean(person.profileId),
      photo: person.photo ?? null,
    });
  };
  addMember(saved.personId, "doing it");
  addMember(saved.managerId, "manager");
  for (const id of saved.extraIds) addMember(id, null);

  const tools = (
    <div className="flex items-center gap-1.5">
      <SaveNote
        state={state}
        dirty={dirty}
        onRetry={() => setRetry((count) => count + 1)}
      />
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon-lg"
            aria-label={canChange ? "Edit task" : "Task details"}
            onClick={edit}
          >
            {canChange ? <Pencil /> : <Eye />}
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          {canChange ? "Edit task" : "Task details"}
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon-lg"
            aria-label="Copy link"
            onClick={() =>
              navigator.clipboard
                .writeText(window.location.href)
                .then(() => toast.success("Link copied"))
                .catch(() => toast.error("Could not copy the link"))
            }
          >
            <Copy />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Copy link</TooltipContent>
      </Tooltip>
      {canDelete ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon-lg"
              aria-label="Delete task"
              className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              onClick={() => setRemoving(true)}
            >
              <Trash2 />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Delete task</TooltipContent>
        </Tooltip>
      ) : null}
    </div>
  );

  return (
    <div
      data-sales="page"
      className={cn(
        FULL_BLEED,
        "flex flex-col gap-3 px-(--side) pt-2 pb-3 md:pt-3 lg:pb-5",
      )}
    >
      <div className="flex shrink-0 flex-wrap items-center gap-2.5 lg:flex-nowrap">
        <BackLink href={back.href} className="min-w-0 shrink">
          {back.label}
        </BackLink>
        <p className="text-muted-foreground text-[13px] font-medium tabular-nums">
          {taskCode(task.number)}
        </p>
        <div className="flex min-w-0 items-center gap-2.5 max-lg:order-last max-lg:basis-full">
          <h1
            className="truncate text-lg font-semibold tracking-[-0.02em]"
            title={draft.title}
          >
            {draft.title}
          </h1>
          <span
            className={cn(
              "shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium",
              TONE_SOFT[TASK_STATUS_TONE[draft.status]],
            )}
          >
            {TASK_STATUS_LABEL[draft.status]}
          </span>
        </div>
        <div className="ml-auto shrink-0">{tools}</div>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          value={view}
          onValueChange={(value) => {
            if (value === "details" || value === "chat") setView(value);
          }}
          className="bg-white max-sm:order-last max-sm:w-full lg:hidden"
        >
          <ToggleGroupItem
            value="details"
            className="data-[state=on]:bg-foreground data-[state=on]:text-background px-3 text-xs max-sm:h-9 max-sm:flex-1"
          >
            Resources
          </ToggleGroupItem>
          <ToggleGroupItem
            value="chat"
            className="data-[state=on]:bg-foreground data-[state=on]:text-background px-3 text-xs max-sm:h-9 max-sm:flex-1"
          >
            Chat
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(21rem,25rem)] xl:grid-cols-[minmax(0,1fr)_28rem]">
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-col gap-4 max-lg:-mx-1 max-lg:overflow-y-auto max-lg:overscroll-contain max-lg:px-1 max-lg:pb-3",
            view === "chat" && "max-lg:hidden",
          )}
        >
          <TaskResources
            home={{ kind: "task", id: task.id }}
            me={chat.me}
            onTask={chat.onTask}
            people={people}
            files={files}
            keys={keys}
            videoUrl={draft.videoUrl}
            links={draft.links}
            linkTitles={draft.linkTitles}
            onLinks={(next) => {
              wait.current = 0;
              setDraft((current) => ({ ...current, ...next }));
            }}
            find={inChat ? "" : search}
            className="lg:min-h-0 lg:flex-1"
          />
        </div>

        <TaskChat
          taskId={task.id}
          me={chat.me}
          owner={chat.owner}
          onTask={chat.onTask}
          linked={chat.linked}
          initial={chat.messages}
          members={members}
          people={people}
          fixedIds={[draft.personId, draft.managerId].filter(
            (id): id is string => Boolean(id),
          )}
          extraIds={draft.extraIds}
          onExtras={(ids) => change("extraIds", ids, true)}
          scope={inChat ? scope : undefined}
          className={cn(
            RAISED,
            "bg-muted h-full",
            view === "details" && "max-lg:hidden",
          )}
        />
      </div>

      {inChat ? null : <PageScope {...scope} />}
      <TaskDialog
        open={editing}
        onOpenChange={setEditing}
        people={people}
        projects={projects}
        form={form}
        note={null}
        onSave={(input: TaskStart, known) => {
          setMade(known);
          wait.current = 0;
          setDraft((current) => ({
            ...current,
            ...input,
            title: input.title.trim(),
          }));
        }}
      />
      <ConfirmDialog
        open={removing}
        onClose={() => setRemoving(false)}
        question={`Delete ${taskCode(task.number)}?`}
        confirm="Delete"
        pending={deleting}
        onConfirm={remove}
      />
    </div>
  );
}

function SaveNote({
  state,
  dirty,
  onRetry,
}: {
  state: SaveState;
  dirty: boolean;
  onRetry: () => void;
}) {
  if (state === "failed")
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-destructive"
        onClick={onRetry}
      >
        Not saved, try again
      </Button>
    );
  if (state === "saving" || dirty)
    return (
      <span className="text-muted-foreground flex items-center gap-1.5 px-2 text-[13px]">
        <Spinner className="size-3.5" />
        Saving
      </span>
    );
  if (state === "saved")
    return (
      <span className="text-muted-foreground flex items-center gap-1.5 px-2 text-[13px]">
        <Check className="size-3.5" />
        Saved
      </span>
    );
  return null;
}
