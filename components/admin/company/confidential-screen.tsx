"use client";

import { Fragment, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import {
  Copy,
  Eye,
  EyeOff,
  Folder,
  FolderOpen,
  FolderPlus,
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
import {
  FolderDialog,
  FolderMenu,
  FolderPicker,
  type FolderDraft,
} from "@/components/admin/company/confidential-folders";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeading } from "@/components/admin/page-heading";
import {
  ConfirmDialog,
  FormDialog,
  FormField,
} from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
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
import {
  folderPath,
  folderTrail,
  folderTree,
  type ConfidentialFolder,
  type ConfidentialItem,
} from "@/lib/company/office";
import { useQuery } from "@/lib/hooks/use-search-scope";
import { cn } from "@/lib/utils";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Karachi",
});

type Editing = { item: ConfidentialItem | null; value: string };

const folderUrl = (id: string | null) =>
  id ? `/confidential?folder=${id}` : "/confidential";

// Everything is already on the page, so opening a folder only changes the address.
const goTo = (id: string | null) =>
  window.history.pushState(null, "", folderUrl(id));

const count = (many: number, word: string) =>
  many ? `${many} ${word}${many === 1 ? "" : "s"}` : null;

export function ConfidentialScreen({
  folders,
  items,
}: {
  folders: ConfidentialFolder[];
  items: ConfidentialItem[];
}) {
  const words = useQuery().trim().toLowerCase();
  const wanted = useSearchParams().get("folder");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [draft, setDraft] = useState<FolderDraft | null>(null);
  const trail = folderTrail(folders, wanted);
  const open = trail.at(-1) ?? null;
  const here = open?.id ?? null;
  const has = (text: string) => text.toLowerCase().includes(words);

  // A search looks in every folder.
  const shownFolders = folderTree(folders)
    .map(({ folder }) => folder)
    .filter((folder) => (words ? has(folder.name) : folder.parentId === here));
  const shownItems = items.filter((item) =>
    words
      ? has(`${item.title} ${folderPath(folders, item.folderId)}`)
      : item.folderId === here,
  );
  const inside = (id: string) => ({
    folders: folders.filter((folder) => folder.parentId === id).length,
    items: items.filter((item) => item.folderId === id).length,
  });
  const isEmpty = (id: string) => {
    const { folders: some, items: more } = inside(id);
    return !some && !more;
  };
  const edit = (folder: ConfidentialFolder) => setDraft(folder);

  return (
    <>
      {open && !words ? (
        <Breadcrumb className="mb-3">
          <BreadcrumbList>
            {[null, ...trail.slice(0, -1)].map((folder) => (
              <Fragment key={folder?.id ?? "top"}>
                <BreadcrumbItem className="min-w-0">
                  <BreadcrumbLink asChild>
                    <FolderLink id={folder?.id ?? null} className="truncate">
                      {folder?.name ?? "Confidential"}
                    </FolderLink>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
              </Fragment>
            ))}
            <BreadcrumbItem className="min-w-0">
              <BreadcrumbPage className="truncate">{open.name}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      ) : null}
      <PageHeading
        title={open && !words ? open.name : "Confidential"}
        action={
          <div className="flex items-center gap-2 max-sm:[&>[data-wide]]:flex-1">
            {open && !words ? (
              <FolderMenu
                folder={open}
                folders={folders}
                empty={isEmpty(open.id)}
                onEdit={() => edit(open)}
                onDeleted={() =>
                  window.history.replaceState(
                    null,
                    "",
                    folderUrl(open.parentId),
                  )
                }
                className="text-muted-foreground size-10 md:size-8"
              />
            ) : null}
            <Button
              data-wide
              type="button"
              variant="admin-secondary"
              size="admin-lg"
              onClick={() => setDraft({ id: null, name: "", parentId: here })}
            >
              <FolderPlus className="size-4" />
              New folder
            </Button>
            <Button
              data-wide
              type="button"
              variant="admin-cta"
              size="admin-lg"
              onClick={() => setEditing({ item: null, value: "" })}
            >
              <Plus className="size-4" />
              Add item
            </Button>
          </div>
        }
      />

      {shownFolders.length ? (
        <ul className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shownFolders.map((folder) => {
            const { folders: some, items: more } = inside(folder.id);
            const above = folderPath(folders, folder.parentId);
            return (
              <li
                key={folder.id}
                className={cn(
                  PANEL,
                  "relative flex min-w-0 items-center gap-3 bg-white py-3 pr-2 pl-4 hover:border-black/20",
                )}
              >
                <span className="bg-gd-green/14 text-gd-green-ink grid size-9 shrink-0 place-items-center rounded-lg">
                  <Folder className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <FolderLink
                    id={folder.id}
                    className="focus-visible:after:ring-ring block truncate text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-[20px] focus-visible:after:ring-2"
                  >
                    {folder.name}
                  </FolderLink>
                  <span className="text-muted-foreground block truncate text-[13px] tabular-nums">
                    {words && above
                      ? `In ${above}`
                      : [count(some, "folder"), count(more, "item")]
                          .filter(Boolean)
                          .join(", ") || "Empty"}
                  </span>
                </div>
                <FolderMenu
                  folder={folder}
                  folders={folders}
                  empty={!some && !more}
                  onEdit={() => edit(folder)}
                  className="text-muted-foreground relative size-10 shrink-0 md:size-8"
                />
              </li>
            );
          })}
        </ul>
      ) : null}

      {shownItems.length ? (
        <ul
          className={cn(
            PANEL,
            "divide-y divide-black/[0.06] overflow-hidden bg-white",
          )}
        >
          {shownItems.map((item) => (
            <Row
              key={item.id}
              item={item}
              place={words ? folderPath(folders, item.folderId) : ""}
              onEdit={(value) => setEditing({ item, value })}
            />
          ))}
        </ul>
      ) : shownFolders.length ? null : words ? (
        <p className="text-muted-foreground py-8 text-center text-sm">
          Nothing matches.
        </p>
      ) : open ? (
        <EmptyState
          icon={FolderOpen}
          title="This folder is empty"
          description="Add an item, or another folder inside it."
        />
      ) : (
        <EmptyState
          icon={LockKeyhole}
          title="Nothing here yet"
          description="Make a folder for each project, then add its passwords and codes. Only a Super Admin can open them."
        />
      )}

      <FolderDialog
        draft={draft}
        folders={folders}
        onClose={() => setDraft(null)}
      />
      <FormDialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.item ? `Edit ${editing.item.title}` : "Add item"}
      >
        {editing ? (
          <ItemForm
            {...editing}
            folders={folders}
            startFolder={words ? null : here}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </FormDialog>
    </>
  );
}

function FolderLink({
  id,
  className,
  children,
}: {
  id: string | null;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={folderUrl(id)}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        goTo(id);
      }}
      className={className}
    >
      {children}
    </a>
  );
}

function Row({
  item,
  place,
  onEdit,
}: {
  item: ConfidentialItem;
  // Where it is, shown while searching.
  place: string;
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
          <span className="text-muted-foreground block truncate tabular-nums">
            {place || dateFormat.format(new Date(item.updatedAt))}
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
  folders: ConfidentialFolder[];
  startFolder: string | null;
  onDone: () => void;
}) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [folderId, setFolderId] = useState(item ? item.folderId : startFolder);
  const [value, setValue] = useState(saved);
  const [draft, setDraft] = useState<FolderDraft | null>(null);
  const [problem, setProblem] = useState("");
  const [saving, start] = useTransition();
  const ready = Boolean(title.trim() && value.trim());

  const save = () =>
    start(async () => {
      setProblem("");
      const result = await saveConfidential(item?.id ?? null, {
        title,
        folderId,
        value: item && value === saved ? null : value,
      }).catch(() => null);
      if (!result?.ok) {
        setProblem(result?.error ?? "That was not saved. Try again.");
        return;
      }
      const path = folderPath(folders, folderId);
      toast.success(path ? `Saved in ${path}` : "Saved");
      onDone();
    });

  return (
    <>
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
        <FormField label="Folder">
          <FolderPicker
            label="Folder"
            folders={folders}
            value={folderId}
            onChange={setFolderId}
            onNew={(name) => setDraft({ id: null, name, parentId: null })}
          />
        </FormField>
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
      <FolderDialog
        draft={draft}
        folders={folders}
        onClose={() => setDraft(null)}
        onSaved={setFolderId}
      />
    </>
  );
}
