"use client";

import { useState, useTransition } from "react";
import {
  ChevronsUpDown,
  Folder,
  LockKeyhole,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { deleteFolder, saveFolder } from "@/app/(admin)/confidential/actions";
import {
  ConfirmDialog,
  FormDialog,
  FormField,
} from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { DialogFooter } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import {
  folderPath,
  folderTree,
  type ConfidentialFolder,
} from "@/lib/company/office";

const TOP = "No folder";

export function FolderPicker({
  label,
  folders,
  value,
  onChange,
  onNew,
}: {
  label: string;
  folders: ConfidentialFolder[];
  value: string | null;
  onChange: (id: string | null) => void;
  onNew?: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const words = query.trim().toLowerCase();
  const shown = folderTree(folders)
    .map((row) => ({ ...row, path: folderPath(folders, row.folder.id) }))
    .filter((row) => row.path.toLowerCase().includes(words));
  const path = folderPath(folders, value);

  const close = () => {
    setOpen(false);
    setQuery("");
  };
  const pick = (id: string | null) => {
    onChange(id);
    close();
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="lg"
          aria-label={`${label}: ${path || TOP}`}
          className="border-input w-full min-w-0 justify-start font-normal"
        >
          {path ? (
            <Folder data-icon="inline-start" />
          ) : (
            <LockKeyhole data-icon="inline-start" />
          )}
          <span className="min-w-0 flex-1 truncate text-left">
            {path || TOP}
          </span>
          <ChevronsUpDown className="text-muted-foreground size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={12}
        className="w-(--radix-popover-trigger-width) min-w-64 p-0"
      >
        <Command shouldFilter={false}>
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder="Find a folder"
            className="outline-none!"
          />
          <CommandList className="max-h-60">
            <CommandGroup>
              {words ? null : (
                <CommandItem
                  value="top"
                  data-checked={value === null}
                  onSelect={() => pick(null)}
                  className="min-h-10 md:min-h-8"
                >
                  <LockKeyhole />
                  {TOP}
                </CommandItem>
              )}
              {shown.map(({ folder, depth, path: full }) => (
                <CommandItem
                  key={folder.id}
                  value={folder.id}
                  data-checked={folder.id === value}
                  onSelect={() => pick(folder.id)}
                  style={
                    words
                      ? undefined
                      : { paddingLeft: `${0.5 + Math.min(depth, 6) * 1.25}rem` }
                  }
                  className="min-h-10 md:min-h-8"
                >
                  <Folder />
                  <span className="truncate">{words ? full : folder.name}</span>
                </CommandItem>
              ))}
              {words && !shown.length && !onNew ? (
                <p className="text-muted-foreground px-2 py-2.5 text-sm">
                  No such folder
                </p>
              ) : null}
            </CommandGroup>
            {onNew ? (
              <CommandGroup className="bg-popover sticky bottom-0 border-t border-black/[0.07]">
                <CommandItem
                  value="new"
                  onSelect={() => {
                    onNew(query.trim());
                    close();
                  }}
                  className="text-gd-green-ink min-h-10 font-medium md:min-h-8"
                >
                  <Plus />
                  <span className="truncate">
                    {words ? `New folder “${query.trim()}”` : "New folder"}
                  </span>
                </CommandItem>
              </CommandGroup>
            ) : null}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export type FolderDraft = {
  // Null makes a new one.
  id: string | null;
  name: string;
  parentId: string | null;
};

export function FolderDialog({
  draft,
  folders,
  onClose,
  onSaved,
}: {
  draft: FolderDraft | null;
  folders: ConfidentialFolder[];
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  return (
    <FormDialog
      open={Boolean(draft)}
      onClose={onClose}
      title={draft?.id ? "Edit folder" : "New folder"}
    >
      {draft ? (
        <FolderForm
          draft={draft}
          folders={folders}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : null}
    </FormDialog>
  );
}

function FolderForm({
  draft,
  folders,
  onClose,
  onSaved,
}: {
  draft: FolderDraft;
  folders: ConfidentialFolder[];
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const [name, setName] = useState(draft.name);
  const [parentId, setParentId] = useState(draft.parentId);
  const [problem, setProblem] = useState("");
  const [saving, start] = useTransition();
  // A folder cannot go inside itself.
  const inside = new Set(
    draft.id
      ? [
          draft.id,
          ...folderTree(folders, draft.id).map(({ folder }) => folder.id),
        ]
      : [],
  );
  const places = folders.filter((folder) => !inside.has(folder.id));

  const save = () =>
    start(async () => {
      setProblem("");
      const result = await saveFolder(draft.id, { name, parentId }).catch(
        () => null,
      );
      if (!result?.ok) {
        setProblem(result?.error ?? "The folder was not saved. Try again.");
        return;
      }
      toast.success(draft.id ? "Folder saved" : "Folder added");
      onSaved?.(result.data.id);
      onClose();
    });

  return (
    <form
      className="space-y-5"
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim() && !saving) save();
      }}
    >
      <FormField label="Name" htmlFor="folder-name">
        <Input
          id="folder-name"
          autoFocus
          autoComplete="off"
          maxLength={40}
          placeholder="Project or client name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="h-10 md:h-8"
        />
      </FormField>
      {places.length ? (
        <FormField label="Inside">
          <FolderPicker
            label="Inside"
            folders={places}
            value={parentId}
            onChange={setParentId}
          />
        </FormField>
      ) : null}
      {problem ? <Problem>{problem}</Problem> : null}
      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={saving || !name.trim()}>
          {saving ? <Spinner data-icon="inline-start" /> : null}
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

export function FolderMenu({
  folder,
  folders,
  empty,
  onEdit,
  onDeleted,
  className,
}: {
  folder: ConfidentialFolder;
  folders: ConfidentialFolder[];
  empty: boolean;
  onEdit: () => void;
  onDeleted?: () => void;
  className?: string;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, start] = useTransition();

  const remove = () =>
    start(async () => {
      const result = await deleteFolder(folder.id).catch(() => null);
      setAsking(false);
      if (!result?.ok) {
        toast.error(result?.error ?? "The folder was not deleted. Try again.");
        return;
      }
      toast.success(`${folder.name} deleted`);
      onDeleted?.();
    });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Options for ${folder.name}`}
            className={className}
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-36">
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil />
            Rename or move
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => setAsking(true)}
          >
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        question={`Delete the folder ${folder.name}?`}
        note={
          empty
            ? "It is empty."
            : `Everything inside is kept. It moves to ${folderPath(folders, folder.parentId) || "the main page"}.`
        }
        confirm="Delete"
        pending={busy}
        onConfirm={remove}
      />
    </>
  );
}
