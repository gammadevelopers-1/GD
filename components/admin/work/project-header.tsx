"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowLeft, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { deleteProject, renameProject } from "@/app/(admin)/tasks/actions";
import { useCanChange } from "@/components/admin/can-change";
import { ProjectLogoPicker } from "@/components/admin/work/project-logo";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { BUTTON_DANGER, BUTTON_SECONDARY } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";

export function ProjectHeader({
  id,
  name: savedName,
  logo,
  logoDark,
  taskCount,
  canDelete,
}: {
  id: string;
  name: string;
  logo: string | null;
  logoDark: string | null;
  taskCount: number;
  canDelete: boolean;
}) {
  const router = useRouter();
  const canChange = useCanChange();
  const [name, setName] = useState(savedName);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  function rename() {
    const clean = name.trim();
    if (!clean || clean === savedName) {
      setName(savedName);
      return;
    }
    startTransition(async () => {
      const result = await renameProject(id, clean);
      if (!result.ok) {
        toast.error(result.error);
        setName(savedName);
        return;
      }
      toast.success("Renamed");
      router.refresh();
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteProject(id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`${savedName} deleted`);
      router.push("/tasks/projects");
    });
  }

  return (
    <div className="space-y-4">
      <Link
        href="/tasks/projects"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-black/55 hover:text-black"
      >
        <ArrowLeft className="size-3.5" />
        Projects
      </Link>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-center gap-3">
        <ProjectLogoPicker
          projectId={id}
          name={savedName}
          logo={logo}
          logoDark={logoDark}
          size="lg"
        />
        <input
          aria-label="Project name"
          className="font-display! text-foreground w-full rounded-xl border border-transparent bg-transparent px-1 text-2xl! leading-tight! font-semibold! tracking-[-0.035em] outline-none hover:border-black/[0.08] focus:border-black/20 focus:bg-white"
          value={name}
          maxLength={120}
          disabled={pending || !canChange}
          onChange={(event) => setName(event.target.value)}
          onBlur={rename}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") {
              setName(savedName);
              event.currentTarget.blur();
            }
          }}
        />
        </div>
        <div className="flex shrink-0 gap-2">
          {canDelete ? (
            <button
              type="button"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-red-700 transition hover:bg-red-50 md:h-8"
              onClick={() => setConfirming(true)}
            >
              <Trash2 className="size-4" />
              Delete
            </button>
          ) : null}
        </div>
      </div>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete {savedName}?</DialogTitle>
            <DialogDescription>
              Its keys and values are deleted for good.
              {taskCount
                ? ` Its ${taskCount === 1 ? "task stays" : `${taskCount} tasks stay`}, with no project.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <button
              type="button"
              className={cn(BUTTON_SECONDARY, "h-10 md:h-8")}
              onClick={() => setConfirming(false)}
            >
              Keep it
            </button>
            <button
              type="button"
              className={cn(BUTTON_DANGER, "h-10 px-4 text-sm md:h-8")}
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
