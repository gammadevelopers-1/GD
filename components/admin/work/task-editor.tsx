"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ArrowLeft, ExternalLink, KeyRound, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { deleteTask, updateTask } from "@/app/(admin)/tasks/actions";
import {
  Field,
  PersonSelect,
  ProjectSelect,
  StatusPill,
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
  type TaskStatus,
  type WorkPerson,
  type WorkProject,
  type WorkTask,
} from "@/lib/work/tasks";

type Draft = {
  title: string;
  projectId: string | null;
  personId: string | null;
  date: string;
  status: TaskStatus;
  description: string;
  videoUrl: string;
  links: string;
};

function draftOf(task: WorkTask): Draft {
  return {
    title: task.title,
    projectId: task.projectId,
    personId: task.personId,
    date: task.date,
    status: task.status,
    description: task.description,
    videoUrl: task.videoUrl ?? "",
    links: task.links,
  };
}

export function TaskEditor({
  task,
  people,
  projects: initialProjects,
  canDelete,
}: {
  task: WorkTask;
  people: WorkPerson[];
  projects: WorkProject[];
  canDelete: boolean;
}) {
  const router = useRouter();
  const [projects, setProjects] = useState(initialProjects);
  const [draft, setDraft] = useState<Draft>(() => draftOf(task));
  const [saved, setSaved] = useState<Draft>(() => draftOf(task));
  const [confirming, setConfirming] = useState(false);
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
    const fresh = draftOf(task);
    setSaved(fresh);
    setDraft(fresh);
  }, [task]);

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

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <Link
        href="/tasks"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-black/50 hover:text-black"
      >
        <ArrowLeft className="size-3.5" />
        Tasks
      </Link>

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

        <section className={cn(PANEL, "grid gap-4 p-4 sm:grid-cols-2 sm:p-5")}>
          <Field label="Project" htmlFor="task-project">
            <ProjectSelect
              id="task-project"
              projects={projects}
              value={draft.projectId}
              onChange={(id) => set("projectId", id)}
              onCreated={(created) =>
                setProjects((list) =>
                  [...list, created].sort((a, b) => a.name.localeCompare(b.name)),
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
          <Field label="Person" htmlFor="task-person">
            <PersonSelect
              id="task-person"
              people={people}
              value={draft.personId}
              onChange={(id) => set("personId", id)}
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
          <Field label="Status" htmlFor="task-status">
            <StatusSelect
              id="task-status"
              value={draft.status}
              onChange={(status) => set("status", status)}
            />
          </Field>
        </section>

        <section className={cn(PANEL, "space-y-4 p-4 sm:p-5")}>
          <Field label="Description" htmlFor="task-description">
            <textarea
              id="task-description"
              className={cn(INPUT, "min-h-[220px] resize-y py-2.5 leading-6")}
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
              className={cn(INPUT, "min-h-[90px] resize-y py-2.5 leading-6")}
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
                    <li key={`${link}-${index}`} className="truncate text-xs">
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
  );
}
