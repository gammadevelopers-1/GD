"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Check, MessageSquareText } from "lucide-react";

import {
  answerContract,
  markOpened,
} from "@/app/(portal)/portal/project/contract-actions";
import { FormDialog, FormField } from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { CONTRACT_NOTE_MAX } from "@/lib/contracts/contract";

// The bar under a contract that waits for the client's answer.
export function ContractAnswer({
  revisionId,
  label,
  name,
  email,
  signs,
}: {
  revisionId: string;
  label: string;
  name: string;
  email: string;
  // True when BoldSign emails it to sign after the approval.
  signs: boolean;
}) {
  const router = useRouter();
  const [box, setBox] = useState<"approve" | "changes" | null>(null);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const [saving, start] = useTransition();

  useEffect(() => {
    void markOpened(revisionId).catch(() => null);
  }, [revisionId]);

  const answer = (approved: boolean) =>
    start(async () => {
      setProblem("");
      const result = await answerContract(
        revisionId,
        approved,
        approved ? "" : note,
        {
          screen: `${window.screen.width} x ${window.screen.height}`,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          language: navigator.language,
        },
      ).catch(() => null);
      if (!result?.ok) {
        setProblem(result?.error ?? "Your answer was not saved. Try again.");
        return;
      }
      setBox(null);
      toast.success(
        approved ? `You approved ${label}` : "Your changes were sent",
      );
      router.refresh();
    });

  const open = (next: typeof box) => {
    setProblem("");
    setBox(next);
  };

  return (
    <>
      <div className="sticky bottom-3 z-20 flex flex-wrap items-center gap-2 rounded-2xl border border-black/[0.09] bg-white p-3 shadow-lg sm:pl-5">
        <p className="min-w-0 flex-1 basis-48 text-sm font-medium">
          Is {label} right for you?
        </p>
        <Button
          type="button"
          variant="outline"
          className="h-10 max-sm:flex-1 md:h-8"
          onClick={() => open("changes")}
        >
          <MessageSquareText />
          Ask for changes
        </Button>
        <Button
          type="button"
          variant="admin-cta"
          size="admin-lg"
          className="max-sm:flex-1"
          onClick={() => open("approve")}
        >
          <Check className="size-4" />
          Approve
        </Button>
      </div>

      <FormDialog
        open={box === "approve"}
        onClose={() => open(null)}
        title={`Approve ${label}?`}
      >
        <div className="space-y-2 text-sm leading-6">
          <p>
            You approve this contract as{" "}
            <span className="font-medium">{name}</span>.
          </p>
          <p className="text-muted-foreground">
            The time, your IP address and this device are saved with your
            approval.
            {signs
              ? ` Then BoldSign emails the same contract to ${email} to sign.`
              : ""}
          </p>
        </div>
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
            disabled={saving}
            onClick={() => answer(true)}
          >
            {saving ? <Spinner data-icon="inline-start" /> : null}
            Approve
          </Button>
        </DialogFooter>
      </FormDialog>

      <FormDialog
        open={box === "changes"}
        onClose={() => open(null)}
        title={`Changes in ${label}`}
      >
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (note.trim() && !saving) answer(false);
          }}
        >
          <FormField label="What should change?" htmlFor="contract-changes">
            <Textarea
              id="contract-changes"
              autoFocus
              rows={6}
              maxLength={CONTRACT_NOTE_MAX}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="For example: pay in two parts, half now and half at the end."
              className="max-h-[40dvh] min-h-32"
            />
          </FormField>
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
            <Button type="submit" size="lg" disabled={saving || !note.trim()}>
              {saving ? <Spinner data-icon="inline-start" /> : null}
              Send to the team
            </Button>
          </DialogFooter>
        </form>
      </FormDialog>
    </>
  );
}
