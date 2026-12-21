"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ArrowLeft, ExternalLink, KeyRound, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { deleteTask, updateTask } from "@/app/(admin)/tasks/actions";
import {
  Field,
  PersonSelect,
  ProjectSelect,
  SELECT,
  SelectShell,
  StatusPill,
  StatusSelect,
} from "@/components/admin/work/fields";
import { TaskChat, type ChatMember } from "@/components/admin/work/task-chat";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  BUTTON_DANGER,
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  INPUT,
  PANEL,
} from "@/lib/admin-ui";
import { cn } from "@/lib/utils";
import {
  linkList,
  safeHref,
  taskCode,
  weekLabel,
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
    messages: TaskMessage[];
  };
}) {
  const router = useRouter();
  const [projects, setProjects] = useState(initialProjects);
  const [draft, setDraft] = useState<Draft>(() => draftOf(task, extraIds));
  const [saved, setSaved] = useState<Draft>(() => draftOf(task, extraIds));
  const [confirming, setConfirming] = useState(false);
  const [view, setView] = useState<"details" | "chat">("details");
  const [pending, startTransition] = useTransition();

  useEffect(() => setProjects(initialProjects), [initialProjects]);

  const dirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(saved),
    [draft, saved],
  );

  // Take fresh server data (someone else's change, a status set from the
  // table) only while nothing is being typed, so a refresh never wipes edits.
  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);
  useEffect(() => {
    if (dirtyRef.current) return;
    const fresh = draftOf(task, extraIds);
    setSaved(fresh);
    setDraft(fresh);
  }, [task, extraIds]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  function save() {
    startTransition(async () => {
      const result = await updateTask(task.id, {
        ...draft,
        videoUrl: draft.videoUrl || null,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setSaved(draft);
      toast.success("Saved");
      router.refresh();
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteTask(task.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`${taskCode(task.number)} deleted`);
      router.push("/tasks");
    });
  }

  const videoHref = safeHref(draft.videoUrl);
  const links = linkList(draft.links);
  const project = projects.find((item) => item.id === draft.projectId);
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

  const onTaskAlready = new Set(
    [draft.personId, draft.managerId, ...draft.extraIds].filter(Boolean),
  );
  const canAdd = people.filter((person) => !onTaskAlready.has(person.id));

  const backLink = (className?: string) => (
    <Link
      href="/tasks"
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-medium text-black/50 hover:text-black",
        className,
      )}
    >
      <ArrowLeft className="size-3.5" />
      Tasks
    </Link>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 lg:hidden">
        {backLink()}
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
            className="data-[state=on]:bg-gd-panel-dark px-3 text-xs data-[state=on]:text-white"
          >
            Details
          </ToggleGroupItem>
          <ToggleGroupItem
            value="chat"
            className="data-[state=on]:bg-gd-panel-dark px-3 text-xs data-[state=on]:text-white"
          >
            Chat
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(340px,420px)] xl:grid-cols-[minmax(0,1fr)_460px]">
        <div
          className={cn(
            "min-w-0 space-y-5",
            view === "chat" && "max-lg:hidden",
          )}
        >
          {backLink("max-lg:hidden")}

          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-sm text-black/45">
              {taskCode(task.number)}
            </span>
            <StatusPill status={saved.status} />
            <span className="font-mono text-xs text-black/45">
              {weekLabel(draft.date || task.date)}
            </span>
          </div>

          <form
            className="space-y-5"
            onSubmit={(event) => {
              event.preventDefault();
              if (dirty && draft.title.trim()) save();
            }}
          >
            <input
              aria-label="Title"
              className="font-display! w-full rounded-xl border border-transparent bg-transparent px-1 text-[1.75rem]! leading-tight! font-semibold! tracking-[-0.04em] text-[#14171a] outline-none placeholder:text-black/25 hover:border-black/[0.08] focus:border-black/20 focus:bg-white sm:text-[2.1rem]!"
              value={draft.title}
              maxLength={200}
              placeholder="Task title"
              onChange={(event) => set("title", event.target.value)}
            />

            <section
              className={cn(PANEL, "grid gap-4 p-4 sm:grid-cols-2 sm:p-5")}
            >
              <Field label="Assigned to" htmlFor="task-person">
                <PersonSelect
                  id="task-person"
                  people={people}
                  value={draft.personId}
                  onChange={(id) => set("personId", id)}
                />
              </Field>
              <Field label="Manager" htmlFor="task-manager">
                <PersonSelect
                  id="task-manager"
                  people={people}
                  value={draft.managerId}
                  onChange={(id) => set("managerId", id)}
                />
              </Field>
              <Field label="Project" htmlFor="task-project">
                <ProjectSelect
                  id="task-project"
                  projects={projects}
                  value={draft.projectId}
                  onChange={(id) => set("projectId", id)}
                  onCreated={(created) =>
                    setProjects((list) =>
                      [...list, created].sort((a, b) =>
                        a.name.localeCompare(b.name),
                      ),
                    )
                  }
                />
                {project ? (
                  <Link
                    href={`/tasks/projects/${project.id}`}
                    className="mt-1.5 inline-flex items-center gap-1 px-1 text-[11px] font-medium text-black/50 hover:text-black"
                  >
                    <KeyRound className="size-3" />
                    Open project page
                  </Link>
                ) : null}
              </Field>
              <Field label="Status" htmlFor="task-status">
                <StatusSelect
                  id="task-status"
                  value={draft.status}
                  onChange={(status) => set("status", status)}
                />
              </Field>
              <Field label="Date" htmlFor="task-date">
                <input
                  id="task-date"
                  type="date"
                  className={cn(INPUT, "h-10")}
                  value={draft.date}
                  onChange={(event) => set("date", event.target.value)}
                />
              </Field>
              <Field label="Also in chat" htmlFor="task-extra">
                <div className="space-y-2">
                  {canAdd.length ? (
                    <SelectShell>
                      <select
                        id="task-extra"
                        className={SELECT}
                        value=""
                        onChange={(event) => {
                          const id = event.target.value;
                          if (id) set("extraIds", [...draft.extraIds, id]);
                        }}
                      >
                        <option value="">Add someone</option>
                        {canAdd.map((person) => (
                          <option key={person.id} value={person.id}>
                            {person.name}
                          </option>
                        ))}
                      </select>
                    </SelectShell>
                  ) : null}
                  {draft.extraIds.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {draft.extraIds.map((id) => (
                        <span
                          key={id}
                          className="inline-flex h-7 items-center gap-1 rounded-full border border-black/[0.09] bg-white pr-1 pl-2.5 text-xs text-black/70"
                        >
                          {byId.get(id)?.name ?? "Removed"}
                          <button
                            type="button"
                            aria-label={`Take ${byId.get(id)?.name ?? "them"} out of the chat`}
                            className="grid size-5 place-items-center rounded-full text-black/40 hover:bg-black/[0.06] hover:text-black"
                            onClick={() =>
                              set(
                                "extraIds",
                                draft.extraIds.filter((item) => item !== id),
                              )
                            }
                          >
                            <X className="size-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              </Field>
            </section>

            <section className={cn(PANEL, "space-y-4 p-4 sm:p-5")}>
              <Field label="Description" htmlFor="task-description">
                <textarea
                  id="task-description"
                  className={cn(
                    INPUT,
                    "min-h-[220px] resize-y py-2.5 leading-6",
                  )}
                  placeholder="What the task is, what done looks like, anything the person needs to know"
                  value={draft.description}
                  maxLength={20000}
                  onChange={(event) => set("description", event.target.value)}
                />
              </Field>

              <Field label="Video link" htmlFor="task-video">
                <div className="flex gap-2">
                  <input
                    id="task-video"
                    type="url"
                    inputMode="url"
                    className={cn(INPUT, "h-10")}
                    placeholder="https://www.loom.com/share/…"
                    value={draft.videoUrl}
                    maxLength={2000}
                    onChange={(event) => set("videoUrl", event.target.value)}
                  />
                  {videoHref ? (
                    <a
                      href={videoHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn(BUTTON_SECONDARY, "h-10 shrink-0")}
                    >
                      <ExternalLink className="size-4" />
                      Open
                    </a>
                  ) : null}
                </div>
              </Field>

              <Field label="Other links (one per line)" htmlFor="task-links">
                <textarea
                  id="task-links"
                  className={cn(
                    INPUT,
                    "min-h-[90px] resize-y py-2.5 leading-6",
                  )}
                  placeholder={"Figma, docs, tickets…"}
                  value={draft.links}
                  maxLength={5000}
                  onChange={(event) => set("links", event.target.value)}
                />
                {links.length ? (
                  <ul className="mt-2 space-y-1 px-1">
                    {links.map((link, index) => {
                      const href = safeHref(link);
                      return (
                        <li
                          key={`${link}-${index}`}
                          className="truncate text-xs"
                        >
                          {href ? (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-800 underline decoration-blue-800/30 underline-offset-2 hover:decoration-blue-800"
                            >
                              {link}
                            </a>
                          ) : (
                            <span className="text-black/55">{link}</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </Field>
            </section>

            <div className="sticky bottom-4 z-10 flex items-center justify-between gap-3 rounded-2xl border border-black/[0.07] bg-white/90 p-2.5 backdrop-blur">
              {canDelete ? (
                <button
                  type="button"
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-red-700 transition hover:bg-red-50"
                  onClick={() => setConfirming(true)}
                >
                  <Trash2 className="size-4" />
                  Delete task
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-3">
                <span className="text-xs text-black/45">
                  {dirty ? "Unsaved changes" : "All saved"}
                </span>
                <button
                  type="submit"
                  className={cn(BUTTON_PRIMARY, "h-10")}
                  disabled={pending || !dirty || !draft.title.trim()}
                >
                  {pending ? "Saving…" : "Save"}
                </button>
              </div>
            </div>
          </form>

          <Dialog open={confirming} onOpenChange={setConfirming}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Delete {taskCode(task.number)}?</DialogTitle>
                <DialogDescription>
                  &ldquo;{task.title}&rdquo; and everything on its page will be
                  gone. This cannot be undone.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="gap-2 sm:gap-2">
                <button
                  type="button"
                  className={cn(BUTTON_SECONDARY, "h-10")}
                  onClick={() => setConfirming(false)}
                >
                  Keep it
                </button>
                <button
                  type="button"
                  className={cn(BUTTON_DANGER, "h-10 px-4 text-sm")}
                  disabled={pending}
                  onClick={remove}
                >
                  Delete
                </button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        <TaskChat
          taskId={task.id}
          number={task.number}
          me={chat.me}
          onTask={chat.onTask}
          linked={chat.linked}
          initial={chat.messages}
          members={members}
          className={cn(
            "h-[calc(100dvh-9.5rem)] lg:sticky lg:top-[4.25rem] lg:h-[calc(100dvh-6.75rem)]",
            view === "details" && "max-lg:hidden",
          )}
        />
      </div>
    </div>
  );
}
