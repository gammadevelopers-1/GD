"use client";

import { useState, useTransition } from "react";
import { Pencil, Plus, Tag, Trash2 } from "lucide-react";

import type { ActionResult } from "@/app/(admin)/tasks/actions";
import { ConfirmButton, FormField } from "@/components/admin/sales/controls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { FOCUS_RING } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";

export function TagChip({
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

export function TagFilter({
  tags,
  value,
  onChange,
  onEdit,
}: {
  tags: string[];
  value: string | null;
  onChange: (tag: string | null) => void;
  onEdit?: () => void;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-1.5">
      <div
        role="group"
        aria-label="Filter by tag"
        className="flex flex-wrap items-center gap-1.5"
      >
        <TagChip on={!value} onClick={() => onChange(null)}>
          All
        </TagChip>
        {tags.map((name) => (
          <TagChip
            key={name}
            on={value === name}
            onClick={() => onChange(value === name ? null : name)}
          >
            {name}
          </TagChip>
        ))}
      </div>
      {onEdit ? (
        <Button
          type="button"
          variant="ghost"
          className="text-muted-foreground h-10 rounded-full md:h-8"
          onClick={onEdit}
        >
          <Tag />
          Edit tags
        </Button>
      ) : null}
    </div>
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

export function TagPicker({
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

export function TagList({
  tags,
  used,
  word,
  onAdd,
  onRename,
  onDelete,
}: {
  tags: string[];
  used: (tag: string) => number;
  // What the tags are on: "document" or "item".
  word: string;
  onAdd: (tag: string) => Promise<ActionResult>;
  onRename?: (tag: string, name: string) => Promise<ActionResult>;
  onDelete: (tag: string) => Promise<ActionResult>;
}) {
  const [busy, start] = useTransition();
  const [busyTag, setBusyTag] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

  const run = (
    tag: string | null,
    action: () => Promise<ActionResult>,
    failed: string,
    onDone?: () => void,
  ) =>
    start(async () => {
      setBusyTag(tag);
      const result = await action().catch(() => null);
      if (result?.ok) onDone?.();
      else toast.error(result?.error ?? failed);
    });

  return (
    <div className="grid gap-4">
      <NewTag
        onAdd={(name) =>
          run(null, () => onAdd(name), "The tag was not saved. Try again.")
        }
        busy={busy && !busyTag}
      />
      <ul className="-mx-2">
        {tags.map((name) => {
          const count = used(name);
          return (
            <li
              key={name}
              className="hover:bg-muted flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm md:min-h-9"
            >
              {onRename && renaming === name ? (
                <RenameTag
                  name={name}
                  busy={busy && busyTag === name}
                  onCancel={() => setRenaming(null)}
                  onSave={(next) =>
                    run(
                      name,
                      () => onRename(name, next),
                      "The tag was not saved. Try again.",
                      () => setRenaming(null),
                    )
                  }
                />
              ) : (
                <>
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                  <span className="text-muted-foreground mr-2 text-xs tabular-nums">
                    {count || null}
                  </span>
                  {onRename ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={`Rename the tag ${name}`}
                      className="text-muted-foreground size-10 md:size-8"
                      onClick={() => setRenaming(name)}
                    >
                      <Pencil />
                    </Button>
                  ) : null}
                  <ConfirmButton
                    variant="outline"
                    size="icon"
                    aria-label={`Delete the tag ${name}`}
                    className="text-muted-foreground size-10 md:size-8"
                    question={`Delete the tag ${name}?`}
                    note={
                      count
                        ? `It comes off ${count} ${word}${count === 1 ? "" : "s"}. The ${word}s stay.`
                        : undefined
                    }
                    confirm="Delete"
                    pending={busy && busyTag === name}
                    onConfirm={() =>
                      run(
                        name,
                        () => onDelete(name),
                        "The tag was not deleted. Try again.",
                      )
                    }
                  >
                    <Trash2 />
                  </ConfirmButton>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function RenameTag({
  name,
  busy,
  onCancel,
  onSave,
}: {
  name: string;
  busy: boolean;
  onCancel: () => void;
  onSave: (name: string) => void;
}) {
  const [text, setText] = useState(name);
  const clean = text.replace(/\s+/g, " ").trim();
  return (
    <form
      className="flex min-w-0 flex-1 gap-2 py-1"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy || !clean) return;
        if (clean === name) onCancel();
        else onSave(clean);
      }}
    >
      <Input
        autoFocus
        aria-label={`New name for ${name}`}
        autoComplete="off"
        maxLength={40}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          onCancel();
        }}
        className="h-9 min-w-0 flex-1 md:h-8"
      />
      <Button type="submit" size="lg" disabled={busy || !clean}>
        {busy ? <Spinner data-icon="inline-start" /> : null}
        Save
      </Button>
    </form>
  );
}
