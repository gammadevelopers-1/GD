"use client";

import { useState, useTransition } from "react";
import {
  Copy,
  Eye,
  EyeOff,
  LockKeyhole,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import {
  deleteConfidential,
  openConfidential,
  saveConfidential,
} from "@/app/(admin)/confidential/actions";
import { TagChip } from "@/components/admin/company/tag-chip";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeading } from "@/components/admin/page-heading";
import {
  ConfirmDialog,
  FormDialog,
  FormField,
} from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { PANEL } from "@/lib/admin-ui";
import { FOLDER_IDEAS, type ConfidentialItem } from "@/lib/company/office";
import { useQuery } from "@/lib/hooks/use-search-scope";
import { cn } from "@/lib/utils";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Karachi",
});

type Editing = { item: ConfidentialItem | null; value: string };

export function ConfidentialScreen({ items }: { items: ConfidentialItem[] }) {
  const words = useQuery().trim().toLowerCase();
  const [wanted, setWanted] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const folders = [
    ...new Set(items.flatMap((item) => (item.folder ? [item.folder] : []))),
  ].sort((a, b) => a.localeCompare(b));
  const folder = wanted && folders.includes(wanted) ? wanted : null;
  const shown = items.filter(
    (item) =>
      (!folder || item.folder === folder) &&
      `${item.title} ${item.folder ?? ""}`.toLowerCase().includes(words),
  );
  const groups = [...folders, null]
    .map((name) => ({
      name,
      items: shown.filter((item) => item.folder === name),
    }))
    .filter((group) => group.items.length);

  return (
    <>
      <PageHeading
        title="Confidential"
        action={
          <Button
            type="button"
            variant="admin-cta"
            size="admin-lg"
            onClick={() => setEditing({ item: null, value: "" })}
          >
            <Plus className="size-4" />
            Add
          </Button>
        }
      />

      {folders.length > 1 ? (
        <div
          role="group"
          aria-label="Filter by folder"
          className="mb-5 flex flex-wrap items-center gap-1.5"
        >
          <TagChip on={!folder} onClick={() => setWanted(null)}>
            All
          </TagChip>
          {folders.map((name) => (
            <TagChip
              key={name}
              on={folder === name}
              onClick={() => setWanted(folder === name ? null : name)}
            >
              {name}
            </TagChip>
          ))}
        </div>
      ) : null}

      {groups.length ? (
        <div className="space-y-6">
          {groups.map((group) => (
            <section key={group.name ?? ""}>
              {folders.length ? (
                <h2 className="mb-2 text-sm font-semibold">
                  {group.name ?? "No folder"}
                </h2>
              ) : null}
              <ul
                className={cn(
                  PANEL,
                  "divide-y divide-black/[0.06] overflow-hidden bg-white",
                )}
              >
                {group.items.map((item) => (
                  <Row
                    key={item.id}
                    item={item}
                    onEdit={(value) => setEditing({ item, value })}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : items.length ? (
        <p className="text-muted-foreground py-8 text-center text-sm">
          Nothing matches.
        </p>
      ) : (
        <EmptyState
          icon={LockKeyhole}
          title="Nothing here yet"
          description="Bank logins, tax numbers and backup codes. Only a Super Admin can open them."
        />
      )}

      <FormDialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.item ? `Edit ${editing.item.title}` : "Add"}
      >
        {editing ? (
          <ItemForm
            {...editing}
            folders={folders}
            startFolder={folder}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </FormDialog>
    </>
  );
}

function Row({
  item,
  onEdit,
}: {
  item: ConfidentialItem;
  onEdit: (value: string) => void;
}) {
  const [value, setValue] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, start] = useTransition();

  // The value is fetched each time and forgotten once it is hidden.
  async function load() {
    const result = await openConfidential(item.id).catch(() => null);
    if (result?.ok) return result.data.value;
    toast.error(result?.error ?? "That could not be opened. Try again.");
    return null;
  }

  const show = () =>
    value === null
      ? start(async () => {
          const loaded = await load();
          setValue(loaded);
        })
      : setValue(null);

  const copy = () =>
    start(async () => {
      const loaded = value ?? (await load());
      if (loaded === null) return;
      try {
        await navigator.clipboard.writeText(loaded);
        toast.success(`${item.title} copied`);
      } catch {
        toast.error("Copy was blocked by the browser.");
      }
    });

  const edit = () =>
    start(async () => {
      const loaded = value ?? (await load());
      setValue(null);
      if (loaded !== null) onEdit(loaded);
    });

  const remove = () =>
    start(async () => {
      const result = await deleteConfidential(item.id).catch(() => null);
      setAsking(false);
      if (result?.ok) toast.success(`${item.title} deleted`);
      else toast.error(result?.error ?? "That was not deleted. Try again.");
    });

  return (
    <li className="px-4 py-2.5 text-[13px]">
      <div className="flex min-h-9 items-center gap-3">
        <span className="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg">
          <LockKeyhole className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">
            {item.title}
          </span>
          <span className="text-muted-foreground block tabular-nums">
            {dateFormat.format(new Date(item.updatedAt))}
          </span>
        </div>
        <div className="text-muted-foreground -mr-2 flex shrink-0 items-center">
          {busy ? <Spinner className="mx-2" /> : null}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={busy}
            aria-label={`${value === null ? "Show" : "Hide"} ${item.title}`}
            title={value === null ? "Show" : "Hide"}
            className="size-10 md:size-8"
            onClick={show}
          >
            {value === null ? <Eye /> : <EyeOff />}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={busy}
            aria-label={`Copy ${item.title}`}
            title="Copy"
            className="size-10 md:size-8"
            onClick={copy}
          >
            <Copy />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Options for ${item.title}`}
                className="size-10 md:size-8"
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-36">
              <DropdownMenuItem onSelect={edit}>
                <Pencil />
                Edit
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
        </div>
      </div>
      {value === null ? null : (
        <pre className="bg-muted mt-2 max-h-72 overflow-y-auto rounded-lg px-3 py-2.5 font-mono text-[13px] leading-5 [overflow-wrap:anywhere] whitespace-pre-wrap select-text">
          {value}
        </pre>
      )}
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        question={`Delete ${item.title}?`}
        note="It is deleted for good."
        confirm="Delete"
        pending={busy}
        onConfirm={remove}
      />
    </li>
  );
}

function ItemForm({
  item,
  value: saved,
  folders,
  startFolder,
  onDone,
}: Editing & {
  folders: string[];
  startFolder: string | null;
  onDone: () => void;
}) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [folder, setFolder] = useState(
    (item ? item.folder : startFolder) ?? "",
  );
  const [value, setValue] = useState(saved);
  const [problem, setProblem] = useState("");
  const [saving, start] = useTransition();
  const choices = [...new Set([...folders, ...FOLDER_IDEAS])];
  const ready = Boolean(title.trim() && value.trim());
  // "bank" goes in the folder that is already called "Bank".
  const sameFolder = choices.find(
    (name) => name.toLowerCase() === folder.trim().toLowerCase(),
  );

  const save = () =>
    start(async () => {
      setProblem("");
      const result = await saveConfidential(item?.id ?? null, {
        title,
        folder: sameFolder ?? folder,
        value: item && value === saved ? null : value,
      }).catch(() => null);
      if (!result?.ok) {
        setProblem(result?.error ?? "That was not saved. Try again.");
        return;
      }
      toast.success("Saved");
      onDone();
    });

  return (
    <form
      className="space-y-5"
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready && !saving) save();
      }}
    >
      <FormField label="Title" htmlFor="confidential-title">
        <Input
          id="confidential-title"
          autoFocus
          autoComplete="off"
          maxLength={120}
          placeholder="Main Gmail"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="h-10 md:h-8"
        />
      </FormField>
      <FormField label="Value" htmlFor="confidential-value">
        <Textarea
          id="confidential-value"
          rows={5}
          autoComplete="off"
          spellCheck={false}
          maxLength={10000}
          placeholder="Password, number or backup codes"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          className="font-mono text-[13px]"
        />
      </FormField>
      <div>
        <FormField label="Folder" htmlFor="confidential-folder">
          <Input
            id="confidential-folder"
            autoComplete="off"
            maxLength={40}
            value={folder}
            onChange={(event) => setFolder(event.target.value)}
            className="h-10 md:h-8"
          />
        </FormField>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {choices.map((name) => (
            <TagChip
              key={name}
              on={sameFolder === name}
              onClick={() => setFolder(sameFolder === name ? "" : name)}
            >
              {name}
            </TagChip>
          ))}
        </div>
      </div>
      {problem ? <Problem>{problem}</Problem> : null}
      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={saving || !ready}>
          {saving ? <Spinner data-icon="inline-start" /> : null}
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}
