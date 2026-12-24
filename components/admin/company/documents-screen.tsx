"use client";

import { useRef, useState, useTransition } from "react";
import {
  Download,
  Files,
  MoreHorizontal,
  Pencil,
  Plus,
  Tag,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import {
  addDocuments,
  addDocumentTag,
  deleteDocument,
  deleteDocumentTag,
  saveDocument,
} from "@/app/(admin)/documents/actions";
import { useCanChange, WriteOnly } from "@/components/admin/can-change";
import {
  FileIcon,
  ImageViewer,
  type OpenImages,
} from "@/components/admin/chat/chat-files";
import {
  pickCompanyFiles,
  sendFiles,
} from "@/components/admin/company/send-files";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeading } from "@/components/admin/page-heading";
import {
  ConfirmButton,
  ConfirmDialog,
  FormDialog,
  FormField,
} from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { FOCUS_RING, PANEL } from "@/lib/admin-ui";
import { fileSize, opensLarge, type ChatFile } from "@/lib/chat/messages";
import type { PickedFile } from "@/lib/chat/upload";
import {
  companyFileUrl,
  titleOf,
  type CompanyDocument,
} from "@/lib/company/files";
import { useQuery } from "@/lib/hooks/use-search-scope";
import { cn } from "@/lib/utils";
import { opensInBrowser } from "@/lib/work/resources";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Karachi",
});

type Waiting = PickedFile & { title: string };

export function DocumentsScreen({
  documents,
  tags,
}: {
  documents: CompanyDocument[];
  tags: string[];
}) {
  const canChange = useCanChange();
  const words = useQuery().trim().toLowerCase();
  const [wanted, pickTag] = useState<string | null>(null);
  const tag = wanted && tags.includes(wanted) ? wanted : null;
  const [adding, setAdding] = useState<Waiting[] | null>(null);
  const [editing, setEditing] = useState<CompanyDocument | null>(null);
  const [editingTags, setEditingTags] = useState(false);
  const [viewing, setViewing] = useState<OpenImages | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const shown = documents.filter(
    (file) =>
      (!tag || file.tags.includes(tag)) &&
      `${file.title} ${file.name} ${file.tags.join(" ")}`
        .toLowerCase()
        .includes(words),
  );
  const large = shown.filter(opensLarge);

  async function add(files: File[]) {
    const picked = await pickCompanyFiles(files);
    if (picked.length)
      setAdding(
        picked.map((item) => ({ ...item, title: titleOf(item.file.name) })),
      );
  }

  return (
    <div
      className="min-h-[60dvh]"
      onDragOver={(event) => {
        if (canChange && event.dataTransfer.types.includes("Files"))
          event.preventDefault();
      }}
      onDrop={(event) => {
        if (!canChange || adding || !event.dataTransfer.files.length) return;
        event.preventDefault();
        void add([...event.dataTransfer.files]);
      }}
    >
      <PageHeading
        title="Documents"
        action={
          <WriteOnly>
            <Button
              type="button"
              variant="admin-cta"
              size="admin-lg"
              onClick={() => picker.current?.click()}
            >
              <Upload className="size-4" />
              Upload
            </Button>
          </WriteOnly>
        }
      />
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        aria-label="Documents"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (files.length) void add(files);
        }}
      />

      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <div
          role="group"
          aria-label="Filter by tag"
          className="flex flex-wrap items-center gap-1.5"
        >
          <TagChip on={!tag} onClick={() => pickTag(null)}>
            All
          </TagChip>
          {tags.map((name) => (
            <TagChip
              key={name}
              on={tag === name}
              onClick={() => pickTag(tag === name ? null : name)}
            >
              {name}
            </TagChip>
          ))}
        </div>
        <WriteOnly>
          <Button
            type="button"
            variant="ghost"
            className="text-muted-foreground h-10 rounded-full md:h-8"
            onClick={() => setEditingTags(true)}
          >
            <Tag />
            Edit tags
          </Button>
        </WriteOnly>
      </div>

      {shown.length ? (
        <ul
          className={cn(
            PANEL,
            "divide-y divide-black/[0.06] overflow-hidden bg-white",
          )}
        >
          {shown.map((file) => (
            <DocumentRow
              key={file.id}
              file={file}
              onView={() =>
                setViewing({ files: large, index: large.indexOf(file) })
              }
              onEdit={() => setEditing(file)}
            />
          ))}
        </ul>
      ) : documents.length ? (
        <p className="text-muted-foreground py-8 text-center text-sm">
          Nothing matches.
        </p>
      ) : (
        <EmptyState
          icon={Files}
          title="No documents yet"
          description="Upload one, or drop files anywhere on this page."
        />
      )}

      <FormDialog
        open={adding !== null}
        onClose={() => setAdding(null)}
        title={adding?.length === 1 ? "Add document" : "Add documents"}
      >
        {adding ? (
          <AddForm
            files={adding}
            tags={tags}
            start={tag ? [tag] : []}
            onDone={() => setAdding(null)}
          />
        ) : null}
      </FormDialog>
      <FormDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title="Edit document"
      >
        {editing ? (
          <EditForm
            file={editing}
            tags={tags}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </FormDialog>
      <FormDialog
        open={editingTags}
        onClose={() => setEditingTags(false)}
        title="Tags"
      >
        <TagList tags={tags} documents={documents} />
      </FormDialog>
      <ImageViewer open={viewing} onChange={setViewing} link={companyFileUrl} />
    </div>
  );
}

function TagChip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "h-10 max-w-full truncate rounded-full border px-3.5 text-[13px] font-medium transition-colors duration-150 md:h-8 md:px-3",
        on
          ? "border-gd-green/30 bg-gd-green/14 text-gd-green-ink"
          : "text-muted-foreground hover:text-foreground border-black/10 hover:bg-black/[0.04]",
        FOCUS_RING,
      )}
    >
      {children}
    </button>
  );
}

function DocumentRow({
  file,
  onView,
  onEdit,
}: {
  file: CompanyDocument;
  onView: () => void;
  onEdit: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, start] = useTransition();
  const opens = opensLarge(file) || opensInBrowser(file);

  const remove = () =>
    start(async () => {
      const result = await deleteDocument(file.id).catch(() => null);
      if (result?.ok) toast.success(`${file.title} deleted`);
      else
        toast.error(
          result?.error ?? "The document was not deleted. Try again.",
        );
      setAsking(false);
    });

  return (
    <li className="flex min-h-14 items-center gap-3 px-4 py-2.5 text-[13px]">
      <span className="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg">
        <FileIcon file={file} className="size-4" />
      </span>
      <div className="min-w-0 flex-1 md:flex md:items-center md:gap-4">
        <div className="min-w-0 md:flex-1">
          <a
            href={companyFileUrl(file, !opens)}
            target={opens ? "_blank" : undefined}
            rel="noopener noreferrer"
            onClick={(event) => {
              if (!opensLarge(file) || event.metaKey || event.ctrlKey) return;
              event.preventDefault();
              onView();
            }}
            className={cn(
              "block truncate rounded text-sm font-medium hover:underline",
              FOCUS_RING,
            )}
          >
            {file.title}
          </a>
          <span className="text-muted-foreground block truncate tabular-nums">
            {dateFormat.format(new Date(file.createdAt))}, {fileSize(file.size)}
          </span>
        </div>
        {file.tags.length ? (
          <span className="flex flex-wrap gap-1 max-md:mt-1.5 md:max-w-[45%] md:justify-end">
            {file.tags.map((name) => (
              <Badge key={name} variant="outline" className="max-w-40">
                <span className="truncate">{name}</span>
              </Badge>
            ))}
          </span>
        ) : null}
      </div>
      <div className="-mr-2 flex shrink-0 items-center">
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="text-muted-foreground size-10 md:size-8"
        >
          <a
            href={companyFileUrl(file, true)}
            aria-label={`Download ${file.title}`}
          >
            <Download />
          </a>
        </Button>
        <WriteOnly>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Options for ${file.title}`}
                className="text-muted-foreground size-10 md:size-8"
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-36">
              <DropdownMenuItem onSelect={onEdit}>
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
        </WriteOnly>
      </div>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        question={`Delete ${file.title}?`}
        note="The file is deleted for good."
        confirm="Delete"
        pending={busy}
        onConfirm={remove}
      />
    </li>
  );
}

// Enter in the box adds the new tag, it does not save the form.
function NewTag({
  onAdd,
  busy,
}: {
  onAdd: (tag: string) => void;
  busy?: boolean;
}) {
  const [text, setText] = useState("");
  const clean = text.replace(/\s+/g, " ").trim();
  function add() {
    if (!clean || busy) return;
    onAdd(clean);
    setText("");
  }
  return (
    <div className="flex gap-2">
      <Input
        aria-label="New tag"
        placeholder="New tag"
        autoComplete="off"
        maxLength={40}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          add();
        }}
        className="h-9 min-w-0 flex-1 md:h-8"
      />
      <Button
        type="button"
        variant="outline"
        size="lg"
        disabled={!clean || busy}
        onClick={add}
      >
        {busy ? <Spinner /> : <Plus />}
        Add
      </Button>
    </div>
  );
}

function TagPicker({
  tags,
  value,
  onChange,
}: {
  tags: string[];
  value: string[];
  onChange: (tags: string[]) => void;
}) {
  const all = [...tags, ...value.filter((name) => !tags.includes(name))];
  return (
    <FormField label="Tags">
      <div className="flex flex-wrap gap-1.5">
        {all.map((name) => (
          <TagChip
            key={name}
            on={value.includes(name)}
            onClick={() =>
              onChange(
                value.includes(name)
                  ? value.filter((other) => other !== name)
                  : [...value, name],
              )
            }
          >
            {name}
          </TagChip>
        ))}
      </div>
      <NewTag
        onAdd={(name) => {
          const same =
            all.find((tag) => tag.toLowerCase() === name.toLowerCase()) ?? name;
          if (!value.includes(same)) onChange([...value, same]);
        }}
      />
    </FormField>
  );
}

function AddForm({
  files,
  tags,
  start: startTags,
  onDone,
}: {
  files: Waiting[];
  tags: string[];
  start: string[];
  onDone: () => void;
}) {
  const [list, setList] = useState(files);
  const [picked, setPicked] = useState(startTags);
  const [problem, setProblem] = useState("");
  const [percent, setPercent] = useState(0);
  const [saving, start] = useTransition();
  const sent = useRef(new Map<string, ChatFile>());

  const save = () =>
    start(async () => {
      setProblem("");
      try {
        const done = await sendFiles(
          "documents",
          list,
          sent.current,
          setPercent,
        );
        const result = await addDocuments(
          done.map((file, index) => ({ ...file, title: list[index].title })),
          picked,
        );
        if (!result.ok) return setProblem(result.error);
        toast.success(
          list.length === 1
            ? "Document added"
            : `${list.length} documents added`,
        );
        onDone();
      } catch (error) {
        setProblem(
          error instanceof Error && /upload|50 MB|empty/.test(error.message)
            ? error.message
            : "The upload did not work. Try again.",
        );
      }
    });

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!saving) save();
      }}
    >
      <ul className="grid gap-3">
        {list.map((item, index) => (
          <li key={item.key} className="flex items-end gap-1">
            <FormField
              label={list.length === 1 ? "Title" : item.file.name}
              htmlFor={`document-${item.key}`}
              className="flex-1 [&_label]:block [&_label]:truncate"
            >
              <Input
                id={`document-${item.key}`}
                autoFocus={index === 0}
                autoComplete="off"
                maxLength={200}
                value={item.title}
                onChange={(event) =>
                  setList(
                    list.map((other) =>
                      other.key === item.key
                        ? { ...other, title: event.target.value }
                        : other,
                    ),
                  )
                }
                className="h-9 md:h-8"
              />
            </FormField>
            {list.length > 1 ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Leave out ${item.file.name}`}
                className="size-9 md:size-8"
                onClick={() =>
                  setList(list.filter((other) => other.key !== item.key))
                }
              >
                <X />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <TagPicker tags={tags} value={picked} onChange={setPicked} />
      {problem ? <Problem>{problem}</Problem> : null}
      <DialogFooter>
        <Button type="button" variant="outline" size="lg" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={saving}>
          {saving ? <Spinner data-icon="inline-start" /> : null}
          {saving && percent ? `Saving ${percent}%` : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function EditForm({
  file,
  tags,
  onDone,
}: {
  file: CompanyDocument;
  tags: string[];
  onDone: () => void;
}) {
  const [title, setTitle] = useState(file.title);
  const [picked, setPicked] = useState(file.tags);
  const [problem, setProblem] = useState("");
  const [saving, start] = useTransition();

  const save = () =>
    start(async () => {
      const result = await saveDocument(file.id, {
        title,
        tags: picked,
      }).catch(() => null);
      if (!result?.ok)
        return setProblem(
          result?.error ?? "The document was not saved. Try again.",
        );
      toast.success("Document saved");
      onDone();
    });

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!saving) save();
      }}
    >
      <FormField label="Title" htmlFor="document-title">
        <Input
          id="document-title"
          autoFocus
          autoComplete="off"
          maxLength={200}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="h-9 md:h-8"
        />
      </FormField>
      <TagPicker tags={tags} value={picked} onChange={setPicked} />
      {problem ? <Problem>{problem}</Problem> : null}
      <DialogFooter>
        <Button type="button" variant="outline" size="lg" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={saving}>
          {saving ? <Spinner data-icon="inline-start" /> : null}
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

function TagList({
  tags,
  documents,
}: {
  tags: string[];
  documents: CompanyDocument[];
}) {
  const [busy, start] = useTransition();
  const [busyTag, setBusyTag] = useState<string | null>(null);

  const add = (name: string) =>
    start(async () => {
      setBusyTag(null);
      const result = await addDocumentTag(name).catch(() => null);
      if (!result?.ok)
        toast.error(result?.error ?? "The tag was not saved. Try again.");
    });
  const remove = (name: string) =>
    start(async () => {
      setBusyTag(name);
      const result = await deleteDocumentTag(name).catch(() => null);
      if (!result?.ok)
        toast.error(result?.error ?? "The tag was not deleted. Try again.");
    });

  return (
    <div className="grid gap-4">
      <NewTag onAdd={add} busy={busy && !busyTag} />
      <ul className="-mx-2">
        {tags.map((name) => {
          const count = documents.filter((file) =>
            file.tags.includes(name),
          ).length;
          return (
            <li
              key={name}
              className="hover:bg-muted flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm md:min-h-9"
            >
              <span className="min-w-0 flex-1 truncate">{name}</span>
              <span className="text-muted-foreground text-xs tabular-nums">
                {count || null}
              </span>
              <ConfirmButton
                variant="ghost"
                size="icon"
                aria-label={`Delete the tag ${name}`}
                className="text-muted-foreground size-10 md:size-8"
                question={`Delete the tag ${name}?`}
                note={
                  count
                    ? `It comes off ${count === 1 ? "1 document" : `${count} documents`}. The documents stay.`
                    : undefined
                }
                confirm="Delete"
                pending={busy && busyTag === name}
                onConfirm={() => remove(name)}
              >
                <Trash2 />
              </ConfirmButton>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
