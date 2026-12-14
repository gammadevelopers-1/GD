"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, CalendarPlus, NotebookPen } from "lucide-react";

import { moveLead } from "@/app/(admin)/sales/actions";
import { Modal } from "@/components/admin/projects/modal";
import { Problem, SubmitButton } from "@/components/admin/sales/parts";
import { TextField } from "@/components/admin/sales/person-fields";
import { useSave } from "@/components/admin/sales/use-save";
import { FormDatePicker } from "@/components/common/form-date-picker";
import { FormSelect } from "@/components/common/form-select";
import { Field } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import { addDays } from "@/lib/booking/schedule";
import { CURRENCIES, STAGE_LABEL, type Stage } from "@/lib/sales/stages";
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

export function firstStageFields(
  stage: Stage,
  today: string,
  lead?: Lead,
): Record<string, string> {
  switch (stage) {
    case "request_sent":
      return { date: lead?.requestSentOn ?? today };
    case "connected":
      return { date: lead?.connectedOn ?? today };
    case "messaged":
      return { messageNumber: String(lead?.messageNumber || 1), date: today };
    case "replied":
      return { replySummary: lead?.replySummary ?? "" };
    case "proposal_sent":
      return { proposalUrl: lead?.proposalUrl ?? "" };
    case "won":
      return {
        service: lead?.wonService ?? "",
        value: lead?.wonValue ? String(lead.wonValue) : "",
        currency: lead?.wonCurrency ?? "USD",
      };
    case "lost":
      return { reason: "" };
    case "nurture":
      return { date: addDays(today, 30) };
    default:
      return {};
  }
}

export function StageFields({
  stage,
  value,
  set,
}: {
  stage: Stage;
  value: Record<string, string>;
  set: (change: Record<string, string>) => void;
}) {
  switch (stage) {
    case "request_sent":
      return (
        <DateField
          label="Date sent"
          value={value.date}
          onChange={(date) => set({ date })}
        />
      );
    case "connected":
      return (
        <DateField
          label="Date accepted"
          value={value.date}
          onChange={(date) => set({ date })}
        />
      );
    case "messaged":
      return (
        <div className="grid grid-cols-2 gap-3">
          <TextField
            id="stage-number"
            label="Message number"
            value={value.messageNumber}
            onChange={(messageNumber) => set({ messageNumber })}
            inputMode="numeric"
          />
          <DateField
            label="Sent on"
            value={value.date}
            onChange={(date) => set({ date })}
          />
        </div>
      );
    case "replied":
      return (
        <TextField
          id="stage-reply"
          label="What they replied"
          value={value.replySummary}
          onChange={(replySummary) => set({ replySummary })}
          maxLength={8000}
          autoFocus
          long
        />
      );
    case "proposal_sent":
      return (
        <TextField
          id="stage-proposal"
          label="Proposal link"
          value={value.proposalUrl}
          onChange={(proposalUrl) => set({ proposalUrl })}
          placeholder="https://"
          inputMode="url"
          autoFocus
        />
      );
    case "won":
      return (
        <div className="space-y-3.5">
          <TextField
            id="stage-service"
            label="Service"
            value={value.service}
            onChange={(service) => set({ service })}
            placeholder="What they are buying"
            maxLength={200}
            autoFocus
          />
          <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
            <TextField
              id="stage-value"
              label="Value"
              value={value.value}
              onChange={(amount) => set({ value: amount })}
              inputMode="decimal"
            />
            <Field label="Currency">
              <FormSelect
                ariaLabel="Currency"
                value={value.currency}
                onValueChange={(currency) => set({ currency })}
                triggerClassName="h-10! w-full rounded-xl bg-white"
                options={CURRENCIES.map((code) => ({
                  value: code,
                  label: code,
                }))}
              />
            </Field>
          </div>
        </div>
      );
    case "lost":
      return (
        <TextField
          id="stage-lost"
          label="Reason"
          value={value.reason}
          onChange={(reason) => set({ reason })}
          placeholder="Why it did not go ahead"
          maxLength={1000}
          autoFocus
          long
        />
      );
    case "nurture":
      return (
        <DateField
          label="Revisit on"
          value={value.date}
          onChange={(date) => set({ date })}
        />
      );
    default:
      return null;
  }
}

export function StageDialog({
  lead,
  stage,
  today,
  onClose,
}: {
  lead: Lead | null;
  stage: Stage | null;
  today: string;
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
          today={today}
          onClose={onClose}
        />
      ) : null}
    </Modal>
  );
}

function StageForm({
  lead,
  stage,
  today,
  onClose,
}: {
  lead: Lead;
  stage: Stage;
  today: string;
  onClose: () => void;
}) {
  const [value, setValue] = useState(() =>
    firstStageFields(stage, today, lead),
  );
  const { pending, problem, save } = useSave();

  if (stage === "meeting_booked")
    return (
      <Elsewhere
        text="Pick the agreed time on the calendar and fill the context. The lead moves here when the call is booked."
        href={`/sales/calendar?person=${lead.id}`}
        label="Open the calendar"
        icon={CalendarPlus}
      />
    );
  if (stage === "meeting_done" && lead.meeting)
    return (
      <Elsewhere
        text="Add the meeting notes and one next step. The lead moves here when the call is saved."
        href={`/sales/meetings/${lead.meeting.id}`}
        label="Open the call"
        icon={NotebookPen}
      />
    );

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save(() => moveLead(lead.id, stage, value), {
          notice: `Moved to ${STAGE_LABEL[stage]}`,
          done: onClose,
        });
      }}
    >
      <StageFields
        stage={stage}
        value={value}
        set={(change) => setValue((before) => ({ ...before, ...change }))}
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

function Elsewhere({
  text,
  href,
  label,
  icon: Icon,
}: {
  text: string;
  href: string;
  label: string;
  icon: typeof CalendarPlus;
}) {
  return (
    <div className="space-y-5">
      <p className="text-[13px] leading-6 text-black/65">{text}</p>
      <div className="flex justify-end">
        <Button asChild variant="admin-cta" size="admin-lg" data-button-fill>
          <Link href={href}>
            <Icon className="size-4" />
            <span className="button-fill-fx__label">{label}</span>
            <ArrowRight className="size-4" />
          </Link>
        </Button>
      </div>
    </div>
  );
}
