"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Send, Trash2 } from "lucide-react";

import {
  discardDraft,
  saveDraft,
  sendRevision,
} from "@/app/(admin)/tasks/projects/[id]/contracts/actions";
import { useCanChange } from "@/components/admin/can-change";
import { IdeaEditor } from "@/components/admin/projects/idea-editor";
import {
  Choose,
  ConfirmDialog,
  FormDialog,
  FormField,
} from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import { DiffCount, DiffView } from "@/components/contracts/diff-view";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { PANEL } from "@/lib/admin-ui";
import {
  CONTRACT_NOTE_MAX,
  revisionLabel,
  type Revision,
} from "@/lib/contracts/contract";
import { compareDocs, type Diff } from "@/lib/contracts/diff";
import type { IdeaDoc } from "@/lib/projects/idea-doc";
import { cn } from "@/lib/utils";

const TYPING_PAUSE = 1200;

type Draft = {
  doc: IdeaDoc;
  cameFrom: "team" | "client";
  reason: string;
  // When it was last saved, so two people cannot overwrite each other.
  seen: string;
};

// The browser can show an older copy of the page after going back.
const kept = new Map<string, Draft>();

const snapshot = ({ doc, cameFrom, reason }: Draft) =>
  JSON.stringify([doc, cameFrom, reason]);

function useDraft(id: string, start: Draft) {
  const [first] = useState(() => {
    const mine = kept.get(id);
    return mine && Date.parse(mine.seen) > Date.parse(start.seen)
      ? mine
      : start;
  });
  const now = useRef(first);
  const saved = useRef(snapshot(first));
  const timer = useRef<number | undefined>(undefined);
  const line = useRef<Promise<string>>(Promise.resolve(""));
  const [state, setState] = useState<"saved" | "typing" | "saving">("saved");
  const [problem, setProblem] = useState("");

  // Gives back what went wrong, or nothing. Saves go one after the other.
  const save = useCallback(() => {
    window.clearTimeout(timer.current);
    line.current = line.current.then(async () => {
      const sending = now.current;
      const words = snapshot(sending);
      if (words === saved.current) {
        setState("saved");
        return "";
      }
      setState("saving");
      const done = await saveDraft(id, {
        doc: JSON.stringify(sending.doc),
        cameFrom: sending.cameFrom,
        reason: sending.reason,
        seen: sending.seen,
      }).catch(() => null);
      if (!done?.ok) {
        const wrong = done?.error ?? "Not saved. Check your internet.";
        setProblem(wrong);
        setState("typing");
        return wrong;
      }
      saved.current = words;
      now.current = { ...now.current, seen: done.data };
      kept.set(id, { ...sending, seen: done.data });
      setProblem("");
      setState(snapshot(now.current) === words ? "saved" : "typing");
      return "";
    });
    return line.current;
  }, [id]);

  const change = useCallback(
    (part: Partial<Omit<Draft, "seen">>) => {
      now.current = { ...now.current, ...part };
      if (snapshot(now.current) === saved.current) return;
      setState("typing");
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void save(), TYPING_PAUSE);
    },
    [save],
  );

  useEffect(() => {
    const leaving = (event: BeforeUnloadEvent) => {
      if (snapshot(now.current) !== saved.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", leaving);
    return () => {
      window.removeEventListener("beforeunload", leaving);
      void save();
    };
  }, [save]);

  const drop = useCallback(() => {
    window.clearTimeout(timer.current);
    saved.current = snapshot(now.current);
    kept.delete(id);
  }, [id]);

  return { first, now, state, problem, change, save, drop };
}

// Writing the contract, what changed so far, and sending it.
export function ContractDraft({
  contractId,
  revision,
  doc,
  before,
  since,
  clients,
  listHref,
}: {
  contractId: string;
  revision: Revision;
  doc: IdeaDoc;
  // The one the client has now. null for the first one.
  before: IdeaDoc | null;
  since: string;
  clients: string[];
  listHref: string;
}) {
  const router = useRouter();
  const canChange = useCanChange();
  const label = revisionLabel(revision);
  const draft = useDraft(revision.id, {
    doc,
    cameFrom: revision.cameFrom,
    reason: revision.reason,
    seen: revision.savedAt,
  });
  const [cameFrom, setCameFrom] = useState(draft.first.cameFrom);
  const [reason, setReason] = useState(draft.first.reason);
  const [diff, setDiff] = useState<Diff | null>(null);
  const [box, setBox] = useState<"send" | "discard" | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, start] = useTransition();

  const open = (next: typeof box) => {
    setProblem("");
    setBox(next);
  };

  const send = () =>
    start(async () => {
      const wrong = await draft.save();
      if (wrong) return setProblem(wrong);
      const sent = await sendRevision(revision.id).catch(() => null);
      if (!sent?.ok)
        return setProblem(sent?.error ?? "It was not sent. Try again.");
      draft.drop();
      setBox(null);
      toast.success(`${label} sent to the client`);
      router.refresh();
    });

  const discard = () =>
    start(async () => {
      draft.drop();
      const gone = await discardDraft(revision.id).catch(() => null);
      if (!gone?.ok)
        return setProblem(gone?.error ?? "It was not deleted. Try again.");
      setBox(null);
      toast.success(`${label} deleted`);
      if (before) router.refresh();
      else router.replace(listHref);
    });

  return (
    <>
      {before ? (
        <section
          aria-label="Why it changes"
          className={cn(
            PANEL,
            "grid gap-4 rounded-2xl bg-white p-4 sm:grid-cols-[13rem_minmax(0,1fr)]",
          )}
        >
          <FormField label="Who asked for it">
            <Choose
              label="Who asked for it"
              value={cameFrom}
              disabled={!canChange}
              onChange={(next) => {
                const from = next === "client" ? "client" : "team";
                setCameFrom(from);
                draft.change({ cameFrom: from });
              }}
              options={[
                { value: "client", label: "The client" },
                { value: "team", label: "Our team" },
              ]}
            />
          </FormField>
          <FormField label="What changes and why" htmlFor="draft-reason">
            <Textarea
              id="draft-reason"
              rows={2}
              readOnly={!canChange}
              maxLength={CONTRACT_NOTE_MAX}
              placeholder="The client reads this next to the changes."
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                draft.change({ reason: event.target.value });
              }}
              className="max-h-48 min-h-8 md:min-h-8"
            />
          </FormField>
        </section>
      ) : null}

      <section className={cn(PANEL, "min-w-0 rounded-2xl bg-white")}>
        <div className="flex flex-wrap items-center gap-2 border-b border-black/[0.06] px-3 py-2.5 sm:px-4">
          {before ? (
            <Tabs
              value={diff ? "changes" : "write"}
              onValueChange={(next) =>
                setDiff(
                  next === "changes"
                    ? compareDocs(before, draft.now.current.doc)
                    : null,
                )
              }
            >
              <TabsList className="max-md:h-11!">
                <TabsTrigger value="write">Write</TabsTrigger>
                <TabsTrigger value="changes">Changes since {since}</TabsTrigger>
              </TabsList>
            </Tabs>
          ) : null}
          {diff ? <DiffCount diff={diff} /> : null}
          <p
            role="status"
            className={cn(
              "text-[13px]",
              draft.problem ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {draft.problem ||
              { saved: "Saved", typing: "Saving...", saving: "Saving..." }[
                draft.state
              ]}
          </p>
          {canChange ? (
            <div className="ml-auto flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Delete draft"
                className="hover:bg-destructive/10 hover:text-destructive size-10 md:size-8"
                onClick={() => open("discard")}
              >
                <Trash2 />
              </Button>
              <Button
                type="button"
                variant="admin-cta"
                size="admin-lg"
                onClick={() => open("send")}
              >
                <Send className="size-4" />
                Send to client
              </Button>
            </div>
          ) : null}
        </div>
        {diff ? <DiffView diff={diff} /> : null}
        <div
          className={cn(
            "[&_.idea-prose]:min-h-[50dvh] [&_.idea-prose>:first-child]:mt-0!",
            diff && "hidden",
          )}
        >
          <IdeaEditor
            key={contractId}
            initialDoc={draft.first.doc}
            editable={canChange}
            placeholder="Write the contract, or paste it from Word."
            onChange={(next) => draft.change({ doc: next as IdeaDoc })}
          />
        </div>
      </section>

      <FormDialog
        open={box === "send"}
        onClose={() => open(null)}
        title={`Send ${label} to the client?`}
      >
        <p className="text-sm leading-6">
          {clients.length ? (
            <>
              <span className="font-medium">{clients.join(", ")}</span>{" "}
              {clients.length === 1 ? "gets" : "get"} an alert and an email.
              After this {label} cannot be edited, a change becomes a new
              revision.
            </>
          ) : (
            "Nobody from the client is on this project yet. Invite them from the project page first."
          )}
        </p>
        {problem ? <Problem>{problem}</Problem> : null}
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            size="lg"
            onClick={() => open(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="lg"
            disabled={busy || !clients.length}
            onClick={send}
          >
            {busy ? <Spinner data-icon="inline-start" /> : null}
            Send
          </Button>
        </DialogFooter>
      </FormDialog>
      <ConfirmDialog
        open={box === "discard"}
        onClose={() => open(null)}
        question={`Delete the draft of ${label}?`}
        note={
          before
            ? `${since} stays as it is.`
            : "The whole contract is deleted, the client never saw it."
        }
        confirm="Delete"
        pending={busy}
        problem={problem}
        onConfirm={discard}
      />
    </>
  );
}
