"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Pencil, Plus } from "lucide-react";

import {
  addContract,
  renameContract,
} from "@/app/(admin)/tasks/projects/[id]/contracts/actions";
import { WriteOnly } from "@/components/admin/can-change";
import { FormDialog, FormField } from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { CONTRACT_TITLE_MAX } from "@/lib/contracts/contract";

export function NewContract({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <WriteOnly>
      <Button
        type="button"
        variant="admin-cta"
        size="admin-lg"
        onClick={() => setOpen(true)}
      >
        <Plus className="size-4" />
        New contract
      </Button>
      <FormDialog
        open={open}
        onClose={() => setOpen(false)}
        title="New contract"
      >
        <NameForm
          button="Start writing"
          save={async (title) => {
            const made = await addContract(projectId, title);
            if (!made.ok) return made.error;
            router.push(`/tasks/projects/${projectId}/contracts/${made.data}`);
            return null;
          }}
          onCancel={() => setOpen(false)}
        />
      </FormDialog>
    </WriteOnly>
  );
}

export function RenameContract({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <WriteOnly>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Rename contract"
        className="size-10 md:size-8"
        onClick={() => setOpen(true)}
      >
        <Pencil />
      </Button>
      <FormDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Rename contract"
      >
        <NameForm
          start={title}
          button="Save"
          save={async (next) => {
            const saved = await renameContract(id, next);
            if (!saved.ok) return saved.error;
            setOpen(false);
            router.refresh();
            return null;
          }}
          onCancel={() => setOpen(false)}
        />
      </FormDialog>
    </WriteOnly>
  );
}

function NameForm({
  start: first = "",
  button,
  save,
  onCancel,
}: {
  start?: string;
  button: string;
  // Gives back what went wrong, or null.
  save: (title: string) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(first);
  const [problem, setProblem] = useState("");
  const [saving, start] = useTransition();
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!title.trim() || saving) return;
        start(async () => {
          setProblem(
            (await save(title).catch(() => "That did not work. Try again.")) ??
              "",
          );
        });
      }}
    >
      <FormField label="Name" htmlFor="contract-name">
        <Input
          id="contract-name"
          autoFocus
          autoComplete="off"
          maxLength={CONTRACT_TITLE_MAX}
          placeholder="Website contract"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="h-10 md:h-8"
        />
      </FormField>
      {problem ? <Problem>{problem}</Problem> : null}
      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={saving || !title.trim()}>
          {saving ? <Spinner data-icon="inline-start" /> : null}
          {button}
        </Button>
      </DialogFooter>
    </form>
  );
}
