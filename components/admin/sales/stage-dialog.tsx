"use client";

import { useState } from "react";

import { moveLead } from "@/app/(admin)/sales/actions";
import { Modal } from "@/components/admin/projects/modal";
import { Problem, SubmitButton } from "@/components/admin/sales/parts";
import { TextField } from "@/components/admin/sales/person-fields";
import { useSave } from "@/components/admin/sales/use-save";
import { FormDatePicker } from "@/components/common/form-date-picker";
import { Field } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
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
    <Field label={label}>
      <FormDatePicker
        name="date"
        ariaLabel={label}
        value={value}
        onValueChange={onChange}
        placeholder="Pick a date"
        triggerClassName="h-10 w-full rounded-xl border-black/[0.09] bg-white px-3 text-sm"
      />
    </Field>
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
    <Modal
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
    </Modal>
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
      <div className="flex justify-end gap-2 pt-1">
        <Button
          type="button"
          variant="admin-ghost"
          size="admin-lg"
          onClick={onClose}
          className="text-[13px]! font-medium!"
        >
          Cancel
        </Button>
        <SubmitButton pending={pending}>Move</SubmitButton>
      </div>
    </form>
  );
}
