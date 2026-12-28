"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  deleteProject,
  saveProject,
  saveProjectLinks,
} from "@/app/(admin)/tasks/actions";
import { useCanChange } from "@/components/admin/can-change";
import { ConfirmDialog } from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import { Field } from "@/components/admin/work/fields";
import { ProjectLogoPicker } from "@/components/admin/work/project-logo";
import { TaskResources } from "@/components/admin/work/task-resources";
import { SharedFiles } from "@/components/clients/shared-files";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, INPUT } from "@/lib/admin-ui";
import type { ClientFile } from "@/lib/clients/files";
import { cn } from "@/lib/utils";
import type { LinkChange, TaskFile, TaskKey } from "@/lib/work/resources";
import {
  cleanProjectCode,
  PROJECT_CODE_MAX,
  type WorkProject,
} from "@/lib/work/tasks";

export function EditProjectDialog({
  project,
  onName,
  open,
  onOpenChange,
}: {
  project: WorkProject;
  // Shows the new name before it is saved, null shows the saved one again.
  onName: (name: string | null) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit project</DialogTitle>
          <DialogDescription>
            Click the logo to change it. A new logo is saved right away.
          </DialogDescription>
        </DialogHeader>
        <EditProject
          project={project}
          onName={onName}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function EditProject({
  project,
  onName,
  onDone,
}: {
  project: WorkProject;
  onName: (name: string | null) => void;
  onDone: () => void;
}) {
  const [name, setName] = useState(project.name);
  const [code, setCode] = useState(project.code ?? "");
  const [problem, setProblem] = useState("");
  const [saving, startSaving] = useTransition();
  const clean = name.trim();

  async function saveName() {
    onDone();
    if (clean === project.name) return;
    onName(clean);
    const result = await saveProject(project.id, { name: clean, code }).catch(
      () => null,
    );
    if (result?.ok) toast.success("Project saved");
    else toast.error(result?.error ?? "The name was not saved. Try again.");
    onName(null);
  }

  // Another project can have the new ID, so the box stays open until it is saved.
  function saveBoth() {
    startSaving(async () => {
      const result = await saveProject(project.id, { name: clean, code }).catch(
        () => null,
      );
      if (!result?.ok)
        return setProblem(
          result?.error ?? "The project was not saved. Try again.",
        );
      toast.success("Project saved");
      onDone();
    });
  }

  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!clean || !code || saving) return;
        if (code === project.code) void saveName();
        else saveBoth();
      }}
    >
      <div className="flex items-end gap-3">
        <ProjectLogoPicker
          projectId={project.id}
          name={project.name}
          logo={project.logo ?? null}
          logoDark={project.logoDark ?? null}
          size="lg"
        />
        <Field label="Name" htmlFor="project-name" className="min-w-0 flex-1">
          <input
            id="project-name"
            autoFocus
            className={cn(INPUT, "h-10 md:h-8")}
            value={name}
            maxLength={120}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Task ID" htmlFor="project-code" className="w-24 shrink-0">
          <input
            id="project-code"
            autoComplete="off"
            spellCheck={false}
            aria-describedby="project-code-note"
            className={cn(INPUT, "h-10 md:h-8")}
            value={code}
            maxLength={PROJECT_CODE_MAX}
            onChange={(event) => {
              setProblem("");
              setCode(cleanProjectCode(event.target.value));
            }}
          />
        </Field>
      </div>
      <p
        id="project-code-note"
        className="text-muted-foreground -mt-2 text-[13px]"
      >
        Tasks are {code || "DT"}-1, {code || "DT"}-2 and so on.
      </p>
      {problem ? <Problem>{problem}</Problem> : null}
      <DialogFooter className="gap-2 sm:gap-2">
        <button
          type="button"
          className={cn(BUTTON_SECONDARY, "h-10 md:h-8")}
          onClick={onDone}
        >
          Cancel
        </button>
        <button
          type="submit"
          className={cn(BUTTON_PRIMARY, "h-10 md:h-8")}
          disabled={!clean || !code || saving}
        >
          Save
        </button>
      </DialogFooter>
    </form>
  );
}

export function DeleteProjectDialog({
  project,
  taskCount,
  open,
  onOpenChange,
}: {
  project: WorkProject;
  taskCount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [pending, startRemoving] = useTransition();

  function remove() {
    startRemoving(async () => {
      const result = await deleteProject(project.id).catch(() => null);
      if (!result?.ok) {
        toast.error(result?.error ?? "The project was not deleted. Try again.");
        return;
      }
      toast.success(`${project.name} deleted`);
      onOpenChange(false);
      router.push("/tasks/projects");
    });
  }

  return (
    <ConfirmDialog
      open={open}
      onClose={() => (pending ? null : onOpenChange(false))}
      question={`Delete ${project.name}?`}
      note={`Its files, links and keys are deleted for good.${
        taskCount
          ? ` Its ${taskCount === 1 ? "task stays" : `${taskCount} tasks stay`}, with no project.`
          : ""
      }`}
      confirm="Delete"
      pending={pending}
      onConfirm={remove}
    />
  );
}

export type ResourcesTab = "team" | "client";

export type ProjectResources = {
  me: string;
  files: TaskFile[];
  keys: TaskKey[];
  links: string;
  linkTitles: Record<string, string>;
  // Files the client sees too. null without a client.
  shared: { files: ClientFile[]; runs: boolean } | null;
};

export function ProjectResourcesDialog({
  project,
  resources,
  tab,
  onTab,
  open,
  onOpenChange,
}: {
  project: WorkProject;
  resources: ProjectResources;
  tab: ResourcesTab;
  onTab: (tab: ResourcesTab) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const canChange = useCanChange();
  const [saved, setSaved] = useState(resources);
  const { shared } = resources;
  const [links, setLinks] = useState(resources.links);
  const [linkTitles, setLinkTitles] = useState(resources.linkTitles);

  if (saved !== resources) {
    setSaved(resources);
    setLinks(resources.links);
    setLinkTitles(resources.linkTitles);
  }

  async function change(next: LinkChange) {
    const after = {
      links: next.links ?? links,
      linkTitles: next.linkTitles ?? linkTitles,
    };
    setLinks(after.links);
    setLinkTitles(after.linkTitles);
    const result = await saveProjectLinks(
      project.id,
      after.links,
      after.linkTitles,
    ).catch(() => null);
    if (result?.ok) return;
    setLinks(links);
    setLinkTitles(linkTitles);
    toast.error(result?.error ?? "The links were not saved. Try again.");
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) router.refresh();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus();
        }}
        className="flex max-h-[85dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
      >
        <DialogHeader className="shrink-0 px-4 pt-4 pr-12 pb-1 sm:px-5">
          <DialogTitle>{project.name} resources</DialogTitle>
        </DialogHeader>
        {shared ? (
          <Tabs
            value={tab}
            onValueChange={(next) => onTab(next as ResourcesTab)}
            className="shrink-0 px-4 pt-2 pb-1 sm:px-5"
          >
            <TabsList className="max-md:h-11!">
              <TabsTrigger value="team">Only the team</TabsTrigger>
              <TabsTrigger value="client">Shared with client</TabsTrigger>
            </TabsList>
          </Tabs>
        ) : null}
        {shared && tab === "client" ? (
          <SharedFiles
            projectId={project.id}
            files={shared.files}
            me={resources.me}
            team
            runs={shared.runs}
            canAdd={canChange}
            empty="Upload one, or drop files here. The client sees them on their Resources page."
            heading={(upload) => (
              <div className="mb-3 flex justify-end">{upload}</div>
            )}
            onChanged={() => router.refresh()}
            className="min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-5 sm:px-5"
          />
        ) : (
          <div data-sales className="flex min-h-0 flex-1 flex-col">
            <TaskResources
              home={{ kind: "project", id: project.id }}
              title={null}
              me={resources.me}
              onTask
              files={resources.files}
              keys={resources.keys}
              videoUrl=""
              links={links}
              linkTitles={linkTitles}
              onLinks={(next) => void change(next)}
              className="min-h-0 flex-1 rounded-none border-0 bg-transparent shadow-none [&>div]:overflow-y-auto"
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
