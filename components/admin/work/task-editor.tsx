"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  FolderKanban,
  Link2,
  Plus,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { toast } from "sonner";

import {
  createProject,
  deleteTask,
  updateTask,
} from "@/app/(admin)/tasks/actions";
import { ConfirmDialog } from "@/components/admin/sales/controls";
import { Fields, WriteOnly } from "@/components/admin/can-change";
import { BackLink, Panel } from "@/components/admin/sales/parts";
import { Face } from "@/components/admin/work/face";
import { TaskChat, type ChatMember } from "@/components/admin/work/task-chat";
import { parseDate, serialiseDate } from "@/components/common/form-date-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  linkList,
  safeHref,
  taskCode,
  type TaskMessage,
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
  description: string;
  videoUrl: string;
  links: string;
};

type SaveState = "idle" | "saving" | "saved" | "failed";

const TYPING_PAUSE = 800;

const CHIP =
  "h-8 max-w-full gap-1.5 bg-white px-2.5 text-[13px] font-normal shadow-xs hover:bg-white hover:shadow-md aria-expanded:bg-white";

const STATUS_DOT: Record<TaskStatus, string> = {
  todo: "bg-[#87928c]",
  in_progress: "bg-blue-600",
  in_review: "bg-amber-500",
  done: "bg-gd-green",
  blocked: "bg-red-600",
};

const STATUS_TINT: Record<TaskStatus, string> = {
  todo: "bg-secondary",
  in_progress: "bg-[oklch(0.97_0.014_255)]",
  in_review: "bg-[oklch(0.97_0.014_95)]",
  done: "bg-[oklch(0.97_0.014_150)]",
  blocked: "bg-[oklch(0.97_0.014_12)]",
};

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

function draftOf(task: WorkTask, extraIds: string[]): Draft {
  return {
    title: task.title,
    projectId: task.projectId,
    personId: task.personId,
    managerId: task.managerId,
    extraIds,
    date: task.date,
    status: task.status,
    description: task.description,
    videoUrl: task.videoUrl ?? "",
    links: task.links,
  };
}

const peopleKey = (draft: Draft) =>
  [draft.personId, draft.managerId, ...draft.extraIds].join(",");

export function TaskEditor({
  task,
  extraIds,
  people,
  projects: initialProjects,
  canDelete,
  chat,
}: {
  task: WorkTask;
  extraIds: string[];
  people: WorkPerson[];
  projects: WorkProject[];
  canDelete: boolean;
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
  const back = home
    ? { href: `/tasks/projects/${home.id}`, label: home.name }
    : { href: "/tasks", label: "All tasks" };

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
      if (peopleKey(before) !== peopleKey(snapshot)) router.refresh();
    }, wait.current);
    wait.current = TYPING_PAUSE;
    return () => window.clearTimeout(timer);
  }, [ready, draft, saved, retry, task.id, router]);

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
    });
  };
  addMember(saved.personId, "doing it");
  addMember(saved.managerId, "manager");
  for (const id of saved.extraIds) addMember(id, null);

  const tools = (
    <div className="flex items-center gap-1">
      <SaveNote
        state={state}
        dirty={dirty}
        onRetry={() => setRetry((count) => count + 1)}
      />
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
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
              variant="ghost"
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
    <div data-sales="page" className="space-y-3">
      <div className="flex items-center gap-2 lg:hidden">
        <span className="mr-auto">
          <BackLink href={back.href}>{back.label}</BackLink>
        </span>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          value={view}
          onValueChange={(value) => {
            if (value === "details" || value === "chat") setView(value);
          }}
          className="bg-white"
        >
          <ToggleGroupItem
            value="details"
            className="data-[state=on]:bg-foreground data-[state=on]:text-background px-3 text-xs"
          >
            Details
          </ToggleGroupItem>
          <ToggleGroupItem
            value="chat"
            className="data-[state=on]:bg-foreground data-[state=on]:text-background px-3 text-xs"
          >
            Chat
          </ToggleGroupItem>
        </ToggleGroup>
        {tools}
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(21rem,25rem)] xl:grid-cols-[minmax(0,1fr)_28rem]">
        <div
          className={cn(
            "min-w-0 space-y-4",
            view === "chat" && "max-lg:hidden",
          )}
        >
          <div className="flex items-center justify-between gap-2 max-lg:hidden">
            <BackLink href={back.href}>{back.label}</BackLink>
            {tools}
          </div>

          <Fields className="space-y-4">
            <header
              className={cn(
                "rounded-2xl p-5 transition-colors duration-300 sm:p-6",
                STATUS_TINT[draft.status],
              )}
            >
              <p className="text-muted-foreground text-[13px] leading-5 tabular-nums">
                {taskCode(task.number)}
              </p>
              <Textarea
                variant="bare"
                aria-label="Title"
                rows={1}
                value={draft.title}
                maxLength={200}
                placeholder="Task title"
                onChange={(event) =>
                  change("title", event.target.value.replace(/\n/g, " "))
                }
                onBlur={() => {
                  if (!draft.title.trim()) change("title", saved.title);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    event.currentTarget.blur();
                  }
                }}
                className="placeholder:text-muted-foreground/60 -mx-1.5 mt-1 field-sizing-content w-[calc(100%+0.75rem)] resize-none rounded-lg px-1.5 py-0 text-2xl leading-8 font-semibold tracking-[-0.03em] hover:bg-white/60 focus:bg-white"
              />
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <StatusMenu
                  value={draft.status}
                  onChange={(status) => change("status", status, true)}
                />
                <PersonPick
                  label="Assigned to"
                  people={people}
                  value={draft.personId}
                  onChange={(id) => change("personId", id, true)}
                />
                <PersonPick
                  label="Manager"
                  people={people}
                  value={draft.managerId}
                  onChange={(id) => change("managerId", id, true)}
                />
                <ProjectPick
                  projects={projects}
                  value={draft.projectId}
                  onChange={(id) => change("projectId", id, true)}
                  onCreated={(project) => setMade((list) => [...list, project])}
                />
                <DatePick
                  value={draft.date}
                  onChange={(day) => change("date", day, true)}
                />
              </div>
            </header>

            <Panel soft title="Description">
              <Textarea
                variant="bare"
                aria-label="Description"
                value={draft.description}
                maxLength={20000}
                placeholder="What needs doing, and what done looks like"
                onChange={(event) => change("description", event.target.value)}
                className="placeholder:text-muted-foreground/70 field-sizing-content min-h-36 resize-none text-[15px] leading-7"
              />
            </Panel>

            <Panel soft title="Links">
              <Links
                videoUrl={draft.videoUrl}
                links={draft.links}
                onVideo={(value, now) => change("videoUrl", value, now)}
                onLinks={(value) => change("links", value, true)}
              />
            </Panel>
          </Fields>
        </div>

        <TaskChat
          taskId={task.id}
          number={task.number}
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
          className={cn(
            "-mx-4 -mb-8 h-[calc(100dvh-var(--shell-top)-3.25rem-var(--chat-keyboard,0px))] sm:-mx-6 sm:-mb-10 md:h-[calc(100dvh-var(--shell-top)-3.5rem-var(--chat-keyboard,0px))] lg:sticky lg:top-(--shell-top) lg:-mt-3 lg:mr-[-2rem] lg:ml-0 lg:h-[calc(100dvh-var(--shell-top))] lg:border-l lg:border-black/[0.07] xl:mr-[-2.5rem]",
            view === "details" && "max-lg:hidden",
          )}
        />
      </div>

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

function StatusMenu({
  value,
  onChange,
}: {
  value: TaskStatus;
  onChange: (status: TaskStatus) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          aria-label={`Status: ${TASK_STATUS_LABEL[value]}`}
          className={CHIP}
        >
          <span
            aria-hidden
            className={cn("size-2 rounded-full", STATUS_DOT[value])}
          />
          <span className="font-medium">{TASK_STATUS_LABEL[value]}</span>
          <ChevronDown className="text-muted-foreground size-3" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-44">
        {TASK_STATUSES.map((status) => (
          <DropdownMenuItem key={status} onSelect={() => onChange(status)}>
            <span
              aria-hidden
              className={cn("size-2 rounded-full", STATUS_DOT[status])}
            />
            {TASK_STATUS_LABEL[status]}
            {status === value ? <Check className="ml-auto" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PersonPick({
  label,
  people,
  value,
  onChange,
}: {
  label: string;
  people: WorkPerson[];
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const person = people.find((item) => item.id === value) ?? null;
  const pick = (id: string | null) => {
    setOpen(false);
    if (id !== value) onChange(id);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          aria-label={`${label}: ${person?.name ?? "no one"}`}
          className={CHIP}
        >
          <span className="text-muted-foreground">{label}</span>
          {person ? (
            <>
              <Face name={person.name} linked={Boolean(person.profileId)} />
              <span className="truncate font-medium">{person.name}</span>
            </>
          ) : (
            <span className="text-muted-foreground">No one</span>
          )}
          <ChevronDown className="text-muted-foreground size-3" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={12} className="w-60 p-0">
        <Command>
          <CommandInput placeholder="Search people" />
          <CommandList>
            <CommandEmpty>No one found</CommandEmpty>
            <CommandGroup>
              <CommandItem
                value="No one"
                data-checked={value === null}
                onSelect={() => pick(null)}
              >
                <span className="text-muted-foreground">No one</span>
              </CommandItem>
              {people.map((item) => (
                <CommandItem
                  key={item.id}
                  value={item.name}
                  data-checked={item.id === value}
                  onSelect={() => pick(item.id)}
                >
                  <Face name={item.name} linked={Boolean(item.profileId)} />
                  {item.name}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function ProjectPick({
  projects,
  value,
  onChange,
  onCreated,
}: {
  projects: WorkProject[];
  value: string | null;
  onChange: (id: string | null) => void;
  onCreated: (project: WorkProject) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const project = projects.find((item) => item.id === value) ?? null;
  const typed = search.trim();
  const exists = projects.some(
    (item) => item.name.toLowerCase() === typed.toLowerCase(),
  );

  const pick = (id: string | null) => {
    setOpen(false);
    setSearch("");
    if (id !== value) onChange(id);
  };

  function create() {
    setCreating(true);
    createProject(typed)
      .then((result) => {
        setCreating(false);
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        onCreated(result.data);
        pick(result.data.id);
        toast.success(`${result.data.name} added`);
      })
      .catch(() => {
        setCreating(false);
        toast.error("The project was not added. Try again.");
      });
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          aria-label={`Project: ${project?.name ?? "none"}`}
          className={CHIP}
        >
          <FolderKanban className="text-muted-foreground size-3.5" />
          <span
            className={cn(
              "truncate",
              project ? "font-medium" : "text-muted-foreground",
            )}
          >
            {project?.name ?? "No project"}
          </span>
          <ChevronDown className="text-muted-foreground size-3" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={12} className="w-64 p-0">
        <Command>
          <CommandInput
            placeholder="Search or add a project"
            value={search}
            onValueChange={setSearch}
          />
          <CommandList>
            <CommandGroup>
              <CommandItem
                value="No project"
                data-checked={value === null}
                onSelect={() => pick(null)}
              >
                <span className="text-muted-foreground">No project</span>
              </CommandItem>
              {projects.map((item) => (
                <CommandItem
                  key={item.id}
                  value={item.name}
                  data-checked={item.id === value}
                  onSelect={() => pick(item.id)}
                >
                  {item.name}
                </CommandItem>
              ))}
              {typed && !exists ? (
                <CommandItem
                  value={`add ${typed}`}
                  disabled={creating}
                  onSelect={create}
                  forceMount
                >
                  {creating ? <Spinner /> : <Plus />}
                  Add &ldquo;{typed}&rdquo;
                </CommandItem>
              ) : null}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function DatePick({
  value,
  onChange,
}: {
  value: string;
  onChange: (day: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const date = parseDate(value);
  const text = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? dayFormat.format(new Date(`${value}T00:00:00Z`))
    : "Pick a date";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          aria-label={`Date: ${text}`}
          className={CHIP}
        >
          <CalendarDays className="text-muted-foreground size-3.5" />
          <span className="font-medium">{text}</span>
          <ChevronDown className="text-muted-foreground size-3" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={12}
        className="w-auto p-0"
      >
        <Calendar
          mode="single"
          selected={date}
          defaultMonth={date}
          weekStartsOn={1}
          onSelect={(next) => {
            const day = serialiseDate(next);
            setOpen(false);
            if (day && day !== value) onChange(day);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

function Links({
  videoUrl,
  links,
  onVideo,
  onLinks,
}: {
  videoUrl: string;
  links: string;
  onVideo: (value: string, now?: boolean) => void;
  onLinks: (value: string) => void;
}) {
  const [adding, setAdding] = useState("");
  const list = linkList(links);
  const video = safeHref(videoUrl);

  function add(text: string) {
    const fresh = linkList(text).filter((item) => !list.includes(item));
    if (!fresh.length) return;
    onLinks([...list, ...fresh].join("\n"));
    setAdding("");
  }

  return (
    <div className="space-y-3">
      <InputGroup className="h-9 bg-white md:h-8">
        <InputGroupAddon>
          <Video />
        </InputGroupAddon>
        <InputGroupInput
          type="url"
          inputMode="url"
          aria-label="Video link"
          value={videoUrl}
          maxLength={2000}
          placeholder="Paste the video link"
          onChange={(event) => onVideo(event.target.value)}
          onBlur={() => onVideo(videoUrl, true)}
        />
        {video ? (
          <InputGroupAddon align="inline-end">
            <InputGroupButton asChild size="icon-xs" aria-label="Open video">
              <a href={video} target="_blank" rel="noopener noreferrer">
                <ExternalLink />
              </a>
            </InputGroupButton>
          </InputGroupAddon>
        ) : null}
      </InputGroup>

      {list.length ? (
        <ul className="-mx-2">
          {list.map((link) => {
            const href = safeHref(link);
            return (
              <li
                key={link}
                className="group hover:bg-muted flex items-center gap-2 rounded-lg px-2 py-1.5"
              >
                <Link2 className="text-muted-foreground size-3.5 shrink-0" />
                {href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 flex-1 truncate text-[13px] text-blue-800 hover:underline"
                  >
                    {link}
                  </a>
                ) : (
                  <span className="min-w-0 flex-1 truncate text-[13px]">
                    {link}
                  </span>
                )}
                <WriteOnly>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Remove ${link}`}
                    className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                    onClick={() =>
                      onLinks(list.filter((item) => item !== link).join("\n"))
                    }
                  >
                    <X />
                  </Button>
                </WriteOnly>
              </li>
            );
          })}
        </ul>
      ) : null}

      <WriteOnly>
        <InputGroup className="h-9 bg-white md:h-8">
          <InputGroupAddon>
            <Plus />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Add a link"
            value={adding}
            maxLength={2000}
            placeholder="Add a link: Figma, docs, tickets"
            onChange={(event) => setAdding(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                add(adding);
              }
            }}
            onBlur={() => add(adding)}
            onPaste={(event) => {
              const text = event.clipboardData.getData("text");
              if (text.includes("\n")) {
                event.preventDefault();
                add(text);
              }
            }}
          />
        </InputGroup>
      </WriteOnly>
    </div>
  );
}
