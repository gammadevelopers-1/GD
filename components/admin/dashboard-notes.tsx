"use client";

import { useEffect, useRef, useState } from "react";
import { Lock, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  deletePrivateNote,
  loadPrivateNote,
  savePrivateNote,
} from "@/app/(admin)/dashboard/actions";
import { ConfirmDialog, FormDialog } from "@/components/admin/sales/controls";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { FOCUS_RING, PANEL } from "@/lib/admin-ui";
import { timeAgo } from "@/lib/projects/format";
import { cn } from "@/lib/utils";
import { NOTE_MAX, noteLines, type PrivateNote } from "@/lib/work/notes";

const TYPING_PAUSE = 800;

const byNewest = (a: PrivateNote, b: PrivateNote) =>
  Date.parse(b.updatedAt) - Date.parse(a.updatedAt);

export function DashboardNotes({ notes: saved }: { notes: PrivateNote[] }) {
  // Changes made here, before the page has loaded them again. null is deleted.
  const [mine, setMine] = useState<Record<string, PrivateNote | null>>({});
  const [open, setOpen] = useState<{
    note: PrivateNote;
    isNew: boolean;
  } | null>(null);
  const [removing, setRemoving] = useState<PrivateNote | null>(null);

  const known = new Map(saved.map((note) => [note.id, note]));
  for (const [id, note] of Object.entries(mine)) {
    const old = known.get(id);
    if (!note) known.delete(id);
    else if (!old || byNewest(note, old) <= 0) known.set(id, note);
  }
  const notes = [...known.values()].sort(byNewest);

  const keep = (note: PrivateNote) =>
    setMine((list) => ({ ...list, [note.id]: note }));

  async function remove(note: PrivateNote) {
    setRemoving(null);
    setMine((list) => ({ ...list, [note.id]: null }));
    if (await deletePrivateNote(note.id).catch(() => false)) return;
    keep(note);
    toast.error("The note was not deleted. Try again.");
  }

  return (
    <section
      aria-labelledby="my-notes"
      className={cn(PANEL, "flex min-w-0 flex-col rounded-2xl bg-white p-5")}
    >
      <div className="mb-2 flex items-center gap-3">
        <h2
          id="my-notes"
          className="text-base font-semibold tracking-[-0.01em]"
        >
          Notes
        </h2>
        <span className="text-muted-foreground flex items-center gap-1 text-xs">
          <Lock className="size-3" />
          Only you
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ml-auto max-md:h-10"
          onClick={() =>
            setOpen({
              isNew: true,
              note: {
                id: crypto.randomUUID(),
                body: "",
                updatedAt: new Date().toISOString(),
              },
            })
          }
        >
          <Plus />
          New note
        </Button>
      </div>

      {notes.length ? (
        <ul className="-mx-2 max-h-64 overflow-y-auto overscroll-contain">
          {notes.map((note) => {
            const { title, rest } = noteLines(note.body);
            return (
              <li
                key={note.id}
                className="flex items-center gap-2 rounded-lg pr-2 transition-colors duration-150 hover:bg-black/[0.04]"
              >
                <button
                  type="button"
                  onClick={() => setOpen({ note, isNew: false })}
                  className={cn(
                    "min-w-0 flex-1 rounded-lg px-2 py-2 text-left",
                    FOCUS_RING,
                  )}
                >
                  <span className="block truncate text-sm font-medium">
                    {title}
                  </span>
                  <span className="text-muted-foreground flex gap-2 text-[13px]">
                    <span
                      suppressHydrationWarning
                      className="shrink-0 tabular-nums"
                    >
                      {timeAgo(note.updatedAt)}
                    </span>
                    <span className="truncate">{rest}</span>
                  </span>
                </button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label={`Delete note ${title.slice(0, 60)}`}
                  title="Delete note"
                  className="hover:bg-destructive/10 hover:text-destructive text-black/55 max-md:size-10"
                  onClick={() => setRemoving(note)}
                >
                  <Trash2 />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted-foreground py-1 text-sm">No notes yet.</p>
      )}

      {open ? (
        <NoteDialog
          key={open.note.id}
          note={open.note}
          isNew={open.isNew}
          onKeep={keep}
          onClose={() => setOpen(null)}
        />
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        question="Delete this note?"
        note={removing ? noteLines(removing.body).title.slice(0, 120) : ""}
        confirm="Delete"
        onConfirm={() => (removing ? void remove(removing) : null)}
      />
    </section>
  );
}

type SaveState = "idle" | "saving" | "saved" | "failed";

const SAVE_TEXT: Record<SaveState, string> = {
  idle: "",
  saving: "Saving",
  saved: "Saved",
  failed: "Not saved",
};

// Saves while typing and once more on closing, so nothing written is lost.
function NoteDialog({
  note,
  isNew,
  onKeep,
  onClose,
}: {
  note: PrivateNote;
  isNew: boolean;
  onKeep: (note: PrivateNote) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(note.body);
  const [state, setState] = useState<SaveState>("idle");
  const sent = useRef(note.body);
  const typed = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  // One save at a time, so an older text never lands after a newer one.
  const queue = useRef(Promise.resolve());

  useEffect(() => {
    if (isNew) return;
    let gone = false;
    loadPrivateNote(note.id)
      .then((fresh) => {
        if (gone || typed.current || !fresh) return;
        sent.current = fresh.body;
        setText(fresh.body);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [isNew, note.id]);

  function save(body: string) {
    window.clearTimeout(timer.current);
    if (!body.trim() || body === sent.current) return;
    sent.current = body;
    setState("saving");
    onKeep({ id: note.id, body, updatedAt: new Date().toISOString() });
    queue.current = queue.current.then(async () => {
      const result = await savePrivateNote(note.id, body).catch(() => null);
      if (result) {
        if (sent.current === body) {
          setState("saved");
          onKeep({ id: note.id, body, updatedAt: result.updatedAt });
        }
        return;
      }
      if (sent.current !== body) return;
      sent.current = "";
      setState("failed");
      toast.error("The note was not saved. Check your internet.", {
        duration: Infinity,
        closeButton: true,
        action: { label: "Try again", onClick: () => save(body) },
      });
    });
  }

  function change(body: string) {
    typed.current = true;
    setText(body);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => save(body), TYPING_PAUSE);
  }

  function close() {
    if (typed.current) save(text);
    onClose();
  }

  return (
    <FormDialog open onClose={close} title={isNew ? "New note" : "Note"}>
      <Textarea
        autoFocus
        aria-label="Note"
        placeholder="Write something"
        value={text}
        maxLength={NOTE_MAX}
        onChange={(event) => change(event.target.value)}
        className="field-sizing-fixed h-[min(24rem,50dvh)] resize-none text-sm leading-6"
      />
      <DialogFooter className="flex-row items-center justify-between sm:justify-between">
        <span
          role="status"
          className={cn(
            "text-muted-foreground text-[13px]",
            state === "failed" && "text-destructive",
          )}
        >
          {SAVE_TEXT[state]}
        </span>
        <Button type="button" size="lg" onClick={close}>
          Done
        </Button>
      </DialogFooter>
    </FormDialog>
  );
}
