"use client";

import { useRef, useState, useTransition } from "react";
import {
  Download,
  Files,
  MoreHorizontal,
  Pencil,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import {
  addClientFiles,
  deleteClientFile,
  saveClientFile,
  startClientUpload,
} from "@/app/(portal)/portal/file-actions";
import {
  FileIcon,
  ImageViewer,
  type OpenImages,
} from "@/components/admin/chat/chat-files";
import {
  pickCompanyFiles,
  sendAll,
} from "@/components/admin/company/send-files";
import { TagChip, TagPicker } from "@/components/admin/company/tags";
import { EmptyState } from "@/components/admin/empty-state";
import {
  ConfirmDialog,
  FormDialog,
  FormField,
} from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import { Face } from "@/components/admin/work/face";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { FOCUS_RING, PANEL } from "@/lib/admin-ui";
import { fileSize, opensLarge, type ChatFile } from "@/lib/chat/messages";
import type { PickedFile } from "@/lib/chat/upload";
import {
  clientFileUrl,
  clientTags,
  INVOICES,
  type ClientFile,
} from "@/lib/clients/files";
import { titleOf } from "@/lib/company/files";
import { uploadProblem } from "@/lib/files/limit";
import { cn } from "@/lib/utils";
import {
  isKind,
  opensInBrowser,
  RESOURCE_KIND_LABEL,
  type ResourceKind,
} from "@/lib/work/resources";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Karachi",
});

type Waiting = PickedFile & { title: string };

const KINDS: ResourceKind[] = ["photo", "video", "document", "chat"];

// Files the team and the client share. Both sides use this list.
export function SharedFiles({
  projectId,
  files,
  me,
  team,
  runs,
  canAdd,
  empty,
  heading,
  onChanged,
  className,
}: {
  projectId: string;
  files: ClientFile[];
  me: string;
  // Only the team renames and deletes. Whoever runs the project can do it
  // for every file, others only for their own.
  team: boolean;
  runs: boolean;
  canAdd: boolean;
  empty: string;
  // Gets the Upload button, so each side puts it where its page has it.
  heading: (upload: React.ReactNode) => React.ReactNode;
  onChanged: () => void;
  className?: string;
}) {
  const [adding, setAdding] = useState<Waiting[] | null>(null);
  const [renaming, setRenaming] = useState<ClientFile | null>(null);
  const [viewing, setViewing] = useState<OpenImages | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  const [tag, setTag] = useState<string | null>(null);
  const [kind, setKind] = useState<ResourceKind | "all">("all");
  const picker = useRef<HTMLInputElement>(null);
  const here = files.filter((file) => !gone.includes(file.id));
  const tags = clientTags(here);
  const kinds = KINDS.filter((item) => here.some((file) => isKind(file, item)));
  const byTag = tag && tags.includes(tag) ? tag : null;
  const byKind = kinds.find((item) => item === kind) ?? "all";
  const shown = here.filter(
    (file) =>
      (!byTag || file.tags.includes(byTag)) &&
      (byKind === "all" || isKind(file, byKind)),
  );
  const large = shown.filter(opensLarge);

  async function add(sources: File[]) {
    const picked = await pickCompanyFiles(sources);
    if (picked.length)
      setAdding(
        picked.map((item) => ({ ...item, title: titleOf(item.file.name) })),
      );
  }

  return (
    <div
      className={className}
      onDragOver={(event) => {
        if (canAdd && event.dataTransfer.types.includes("Files"))
          event.preventDefault();
      }}
      onDrop={(event) => {
        if (!canAdd || adding || !event.dataTransfer.files.length) return;
        event.preventDefault();
        void add([...event.dataTransfer.files]);
      }}
    >
      {heading(
        canAdd ? (
          <Button
            type="button"
            variant="admin-cta"
            size="admin-lg"
            onClick={() => picker.current?.click()}
          >
            <Upload className="size-4" />
            Upload
          </Button>
        ) : null,
      )}
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        aria-label="Files to share"
        onChange={(event) => {
          const picked = [...(event.target.files ?? [])];
          event.target.value = "";
          if (picked.length) void add(picked);
        }}
      />

      {here.length ? (
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <TagChip on={!byTag} onClick={() => setTag(null)}>
            All
          </TagChip>
          {tags.map((name) => (
            <TagChip
              key={name}
              on={byTag === name}
              onClick={() => setTag(byTag === name ? null : name)}
            >
              {name}
            </TagChip>
          ))}
          {kinds.length > 1 ? (
            <Select
              value={byKind}
              onValueChange={(next) => setKind(next as typeof kind)}
            >
              <SelectTrigger
                aria-label="Type of file"
                className="ml-auto h-10! w-36 bg-white md:h-8!"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="all">All types</SelectItem>
                {kinds.map((item) => (
                  <SelectItem key={item} value={item}>
                    {RESOURCE_KIND_LABEL[item]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
        </div>
      ) : null}
      {shown.length ? (
        <ul
          className={cn(
            PANEL,
            "divide-y divide-black/[0.06] overflow-hidden bg-white",
          )}
        >
          {shown.map((file) => (
            <FileRow
              key={file.id}
              file={file}
              mine={file.addedBy === me}
              canChange={
                team &&
                canAdd &&
                !file.fromChat &&
                (runs || file.addedBy === me)
              }
              onView={() =>
                setViewing({ files: large, index: large.indexOf(file) })
              }
              onRename={() => setRenaming(file)}
              onDeleted={() => {
                setGone((now) => [...now, file.id]);
                onChanged();
              }}
            />
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={Files}
          title={
            byTag === INVOICES && byKind === "all"
              ? "No invoices yet"
              : here.length
                ? "Nothing here"
                : "No files yet"
          }
          description={
            here.length ? "Pick All to see every file again." : empty
          }
        />
      )}

      <FormDialog
        open={adding !== null}
        onClose={() => setAdding(null)}
        title={adding?.length === 1 ? "Share a file" : "Share files"}
      >
        {adding ? (
          <AddForm
            projectId={projectId}
            files={adding}
            tags={tags}
            tag={byTag}
            onDone={(saved) => {
              setAdding(null);
              if (saved) onChanged();
            }}
          />
        ) : null}
      </FormDialog>
      <FormDialog
        open={renaming !== null}
        onClose={() => setRenaming(null)}
        title="Edit file"
      >
        {renaming ? (
          <EditForm
            file={renaming}
            tags={tags}
            onDone={(saved) => {
              setRenaming(null);
              if (saved) onChanged();
            }}
          />
        ) : null}
      </FormDialog>
      <ImageViewer open={viewing} onChange={setViewing} link={clientFileUrl} />
    </div>
  );
}

function FileRow({
  file,
  mine,
  canChange,
  onView,
  onRename,
  onDeleted,
}: {
  file: ClientFile;
  mine: boolean;
  canChange: boolean;
  onView: () => void;
  onRename: () => void;
  onDeleted: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, start] = useTransition();
  const opens = opensLarge(file) || opensInBrowser(file);

  const remove = () =>
    start(async () => {
      const result = await deleteClientFile(file.id).catch(() => null);
      setAsking(false);
      if (!result?.ok) {
        toast.error(result?.error ?? "The file was not deleted. Try again.");
        return;
      }
      toast.success(`${file.title} deleted`);
      onDeleted();
    });

  return (
    <li className="flex min-h-14 items-center gap-3 px-4 py-2.5 text-[13px]">
      <span className="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg">
        <FileIcon file={file} className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <a
          href={clientFileUrl(file, !opens)}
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
        <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 tabular-nums">
          <Face name={file.addedByName} photo={file.addedByPhoto} />
          <span className="truncate">
            {mine ? "You" : file.addedByName},{" "}
            {dateFormat.format(new Date(file.createdAt))}, {fileSize(file.size)}
            {file.fromChat ? ", from chat" : null}
          </span>
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {file.tags.map((name) => (
          <span
            key={name}
            className="bg-muted text-muted-foreground max-w-28 truncate rounded-full px-2 py-0.5 text-xs font-medium max-sm:hidden"
          >
            {name}
          </span>
        ))}
        <Button
          asChild
          variant="outline"
          size="icon"
          className="text-muted-foreground size-10 md:size-8"
        >
          <a
            href={clientFileUrl(file, true)}
            aria-label={`Download ${file.title}`}
          >
            <Download />
          </a>
        </Button>
        {canChange ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={`Options for ${file.title}`}
                className="text-muted-foreground size-10 md:size-8"
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-36">
              <DropdownMenuItem onSelect={onRename}>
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
        ) : null}
      </div>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        question={`Delete ${file.title}?`}
        note="It is deleted for everyone on the project."
        confirm="Delete"
        pending={busy}
        onConfirm={remove}
      />
    </li>
  );
}

function AddForm({
  projectId,
  files,
  tags,
  tag,
  onDone,
}: {
  projectId: string;
  files: Waiting[];
  tags: string[];
  // The tag the list is on now.
  tag: string | null;
  onDone: (saved: boolean) => void;
}) {
  const [list, setList] = useState(files);
  const [picked, setPicked] = useState<string[]>(tag ? [tag] : []);
  const [problem, setProblem] = useState("");
  const [percent, setPercent] = useState(0);
  const [saving, start] = useTransition();
  const sent = useRef(new Map<string, ChatFile>());

  const save = () =>
    start(async () => {
      setProblem("");
      try {
        const done = await sendAll(
          (file) => startClientUpload(projectId, file),
          list,
          sent.current,
          setPercent,
        );
        const result = await addClientFiles(
          projectId,
          done.map((file, index) => ({ ...file, title: list[index].title })),
          picked,
        );
        if (!result.ok) return setProblem(result.error);
        toast.success(
          list.length === 1 ? "File shared" : `${list.length} files shared`,
        );
        onDone(true);
      } catch (error) {
        setProblem(uploadProblem(error));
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
              label={list.length === 1 ? "Name" : item.file.name}
              htmlFor={`file-${item.key}`}
              className="flex-1 [&_label]:block [&_label]:truncate"
            >
              <Input
                id={`file-${item.key}`}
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
                className="h-10 md:h-8"
              />
            </FormField>
            {list.length > 1 ? (
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={`Leave out ${item.file.name}`}
                className="size-10 md:size-8"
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
        <Button
          type="button"
          variant="ghost"
          size="lg"
          onClick={() => onDone(false)}
        >
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={saving}>
          {saving ? <Spinner data-icon="inline-start" /> : null}
          {saving && percent ? `Sharing ${percent}%` : "Share"}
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
  file: ClientFile;
  tags: string[];
  onDone: (saved: boolean) => void;
}) {
  const [title, setTitle] = useState(file.title);
  const [picked, setPicked] = useState(file.tags);
  const [problem, setProblem] = useState("");
  const [saving, start] = useTransition();

  const save = () =>
    start(async () => {
      const result = await saveClientFile(file.id, title, picked).catch(
        () => null,
      );
      if (!result?.ok) {
        setProblem(result?.error ?? "The file was not saved. Try again.");
        return;
      }
      onDone(true);
    });

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (title.trim() && !saving) save();
      }}
    >
      <FormField label="Name" htmlFor="file-name">
        <Input
          id="file-name"
          autoFocus
          autoComplete="off"
          maxLength={200}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="h-10 md:h-8"
        />
      </FormField>
      <TagPicker tags={tags} value={picked} onChange={setPicked} />
      {problem ? <Problem>{problem}</Problem> : null}
      <DialogFooter>
        <Button
          type="button"
          variant="ghost"
          size="lg"
          onClick={() => onDone(false)}
        >
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={saving || !title.trim()}>
          {saving ? <Spinner data-icon="inline-start" /> : null}
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}
