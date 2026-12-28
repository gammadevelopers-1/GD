"use client";

import { useRef, useState, useTransition } from "react";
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

import {
  addConfidentialTag,
  deleteConfidential,
  deleteConfidentialTag,
  findInValues,
  openConfidential,
  renameConfidentialTag,
  saveConfidential,
} from "@/app/(admin)/confidential/actions";
import { TagFilter, TagList, TagPicker } from "@/components/admin/company/tags";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeading } from "@/components/admin/page-heading";
import {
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
import { Textarea } from "@/components/ui/textarea";
import { PANEL } from "@/lib/admin-ui";
import type { ConfidentialItem } from "@/lib/company/office";
import type { Tags } from "@/lib/company/tags";
import { useQuery, useSearchScope } from "@/lib/hooks/use-search-scope";
import { cn } from "@/lib/utils";

type Editing = { item: ConfidentialItem | null; value: string };

// The words stay out of the address, because they can be a password.
function useWords() {
  const linked = useQuery();
  const [seen, setSeen] = useState(linked);
  const [words, setWords] = useState(linked);
  const [inValue, setInValue] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const latest = useRef("");

  if (seen !== linked) {
    setSeen(linked);
    setWords(linked);
    setInValue([]);
  }

  async function search(text: string) {
    latest.current = text;
    setWords(text);
    setInValue([]);
    setBusy(Boolean(text));
    if (!text) return;
    const result = await findInValues(text).catch(() => null);
    if (latest.current !== text) return;
    setBusy(false);
    if (result?.ok) setInValue(result.data.ids);
    else toast.error(result?.error ?? "Search did not work. Try again.");
  }

  useSearchScope({
    label: "Confidential",
    placeholder: "Title, tag or value",
    value: words,
    busy,
    search: (text) => void search(text),
  });
  return { words: words.trim().toLowerCase(), inValue, busy };
}

export function ConfidentialScreen({
  items,
  tags: { all: tags, own },
}: {
  items: ConfidentialItem[];
  tags: Tags;
}) {
  const { words, inValue, busy } = useWords();
  const [wanted, pickTag] = useState<string | null>(null);
  const tag = wanted && tags.includes(wanted) ? wanted : null;
  const [editing, setEditing] = useState<Editing | null>(null);
  const [editingTags, setEditingTags] = useState(false);
  const shown = items.filter(
    (item) =>
      (!tag || item.tags.includes(tag)) &&
      ([item.title, ...item.tags].some((text) =>
        text.toLowerCase().includes(words),
      ) ||
        inValue.includes(item.id)),
  );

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
      <TagFilter
        tags={tags}
        value={tag}
        onChange={pickTag}
        onEdit={() => setEditingTags(true)}
      />

      {shown.length ? (
        <ul
          className={cn(
            PANEL,
            "divide-y divide-black/[0.06] overflow-hidden bg-white",
          )}
        >
          {shown.map((item) => (
            <Row
              key={item.id}
              item={item}
              found={inValue.includes(item.id)}
              onEdit={(value) => setEditing({ item, value })}
            />
          ))}
        </ul>
      ) : items.length ? (
        <p className="text-muted-foreground py-8 text-center text-sm">
          {busy ? "Searching" : "Nothing matches."}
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
            tags={tags}
            startTags={tag ? [tag] : []}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </FormDialog>
      <FormDialog
        open={editingTags}
        onClose={() => setEditingTags(false)}
        title="Tags"
      >
        <TagList
          tags={own}
          used={(name) =>
            items.filter((item) => item.tags.includes(name)).length
          }
          word="item"
          onAdd={addConfidentialTag}
          onRename={renameConfidentialTag}
          onDelete={deleteConfidentialTag}
        />
      </FormDialog>
    </>
  );
}

function Row({
  item,
  found,
  onEdit,
}: {
  item: ConfidentialItem;
  // The search found it in the value.
  found: boolean;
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
    <li className="flex items-start gap-3 px-4 py-2.5 text-[13px]">
      <span className="bg-muted text-muted-foreground mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg">
        <LockKeyhole className="size-4" />
      </span>
      <div className="min-w-0 flex-1 md:flex md:items-start md:gap-4">
        <div className="min-w-0 md:flex-1">
          <span className="block truncate text-sm font-medium">
            {item.title}
          </span>
          {value === null ? (
            <span className="text-muted-foreground flex items-center gap-2">
              <span
                aria-hidden
                className="font-mono tracking-[0.2em] select-none"
              >
                ••••••••
              </span>
              {found ? "Found in the value" : null}
            </span>
          ) : (
            <pre className="bg-muted mt-1 max-h-72 overflow-y-auto rounded-lg px-3 py-2 font-mono text-[13px] leading-5 [overflow-wrap:anywhere] whitespace-pre-wrap select-text">
              {value}
            </pre>
          )}
        </div>
        {item.tags.length ? (
          <span className="flex flex-wrap gap-1 max-md:mt-1.5 md:max-w-[45%] md:justify-end md:pt-2.5">
            {item.tags.map((name) => (
              <Badge key={name} variant="outline" className="max-w-40">
                <span className="truncate">{name}</span>
              </Badge>
            ))}
          </span>
        ) : null}
      </div>
      <div className="text-muted-foreground flex shrink-0 items-center gap-1.5 md:pt-1">
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={busy}
          aria-label={`${value === null ? "Show" : "Hide"} ${item.title}`}
          title={value === null ? "Show" : "Hide"}
          className="size-10 md:size-8"
          onClick={show}
        >
          {busy ? <Spinner /> : value === null ? <Eye /> : <EyeOff />}
        </Button>
        <Button
          type="button"
          variant="outline"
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
              variant="outline"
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
  tags,
  startTags,
  onDone,
}: Editing & {
  tags: string[];
  startTags: string[];
  onDone: () => void;
}) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [value, setValue] = useState(saved);
  const [picked, setPicked] = useState(item?.tags ?? startTags);
  const [problem, setProblem] = useState("");
  const [saving, start] = useTransition();
  const ready = Boolean(title.trim() && value.trim());

  const save = () =>
    start(async () => {
      setProblem("");
      const result = await saveConfidential(item?.id ?? null, {
        title,
        tags: picked,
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
      className="grid gap-4"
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
          rows={4}
          autoComplete="off"
          spellCheck={false}
          maxLength={10000}
          placeholder="Password, number or backup codes"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          className="font-mono text-[13px]"
        />
      </FormField>
      <TagPicker tags={tags} value={picked} onChange={setPicked} />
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
