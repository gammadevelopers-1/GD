"use client";

import { useState } from "react";

import { moveLead } from "@/app/(admin)/sales/actions";
import { Problem, SubmitButton } from "@/components/admin/sales/parts";
import { TextField } from "@/components/admin/sales/person-fields";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import {
  FormDialog,
  FormField,
  DatePicker,
} from "@/components/admin/sales/controls";
import { DialogFooter } from "@/components/ui/dialog";
import { STAGE_LABEL, type Stage } from "@/lib/sales/stages";
import type { LeadCard } from "@/lib/sales/types";

export type Lead = Pick<
  LeadCard,
  | "id"
  | "fullName"
  | "stage"
  | "requestSentOn"
  | "connectedOn"
  | "messageNumber"
  | "replySummary"
  | "proposalUrl"
  | "wonService"
  | "wonValue"
  | "wonCurrency"
  | "meeting"
>;

export function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <FormField label={label}>
      <DatePicker label={label} value={value} onChange={onChange} />
    </FormField>
  );
}

export function StageDialog({
  lead,
  stage,
  onClose,
}: {
  lead: Lead | null;
  stage: Stage | null;
  onClose: () => void;
}) {
  return (
    <FormDialog
      open={Boolean(lead && stage)}
      onClose={onClose}
      title={lead && stage ? `${lead.fullName} to ${STAGE_LABEL[stage]}` : ""}
    >
      {lead && stage ? (
        <StageForm
          key={`${lead.id}-${stage}`}
          lead={lead}
          stage={stage}
          onClose={onClose}
        />
      ) : null}
    </FormDialog>
  );
}

function StageForm({
  lead,
  stage,
  onClose,
}: {
  lead: Lead;
  stage: Stage;
  onClose: () => void;
}) {
  const [reply, setReply] = useState(lead.replySummary ?? "");
  const { pending, problem, save } = useSave();

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save(() => moveLead(lead.id, stage, { replySummary: reply }), {
          notice: `Moved to ${STAGE_LABEL[stage]}`,
          done: onClose,
        });
      }}
    >
      <TextField
        id="stage-reply"
        label="What they replied"
        value={reply}
        onChange={setReply}
        placeholder="Optional"
        maxLength={8000}
        autoFocus
        long
      />
      {problem ? <Problem>{problem.message}</Problem> : null}
      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onClose}>
          Cancel
        </Button>
        <SubmitButton pending={pending}>Move</SubmitButton>
      </DialogFooter>
    </form>
  );
}
