"use client";

import Link from "next/link";
import { useState } from "react";
import { MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";

import { removeStep, saveStep, tickStep } from "@/app/(admin)/sales/actions";
import { Modal } from "@/components/admin/projects/modal";
import { Nothing, Problem, SubmitButton } from "@/components/admin/sales/parts";
import { TextField } from "@/components/admin/sales/person-fields";
import { DateField } from "@/components/admin/sales/stage-dialog";
import { useSave } from "@/components/admin/sales/use-save";
import { FormSelect } from "@/components/common/form-select";
import { Field } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { addDays } from "@/lib/booking/schedule";
import { dueLabel } from "@/lib/sales/status";
import type { SalesMember, Step } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

export function StepForm({
  personId,
  meetingId,
  step,
  team,
  today,
  defaultWho,
  onDone,
}: {
  personId: string;
  meetingId: string | null;
  step?: Step;
  team: SalesMember[];
  today: string;
  defaultWho: string | null;
  onDone: () => void;
}) {
  const [title, setTitle] = useState(step?.title ?? "");
  const [who, setWho] = useState(
    step
      ? step.side === "theirs"
        ? "theirs"
        : (step.ownerId ?? "")
      : (defaultWho ?? team[0]?.id ?? ""),
  );
  const [dueOn, setDueOn] = useState(step?.dueOn ?? addDays(today, 2));
  const { pending, problem, save } = useSave();

  return (
    <form
      className="space-y-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        save(
          () =>
            saveStep({
              id: step?.id ?? null,
              personId,
              meetingId: step ? step.meetingId : meetingId,
              title,
              who,
              dueOn,
            }),
          {
            notice: step ? "Next step saved" : "Next step added",
            done: onDone,
          },
        );
      }}
    >
      <TextField
        id="step-title"
        label="What"
        value={title}
        onChange={setTitle}
        placeholder="Send the proposal"
        maxLength={300}
        autoFocus
      />
      <div className="grid gap-3.5 sm:grid-cols-2">
        <Field label="Who">
          <FormSelect
            ariaLabel="Who"
            value={who}
            onValueChange={setWho}
            triggerClassName="h-10! w-full rounded-xl bg-white"
            options={[
              ...team.map((member) => ({
                value: member.id,
                label: member.name,
              })),
              { value: "theirs", label: "Them, they promised it" },
            ]}
          />
        </Field>
        <DateField label="Due" value={dueOn} onChange={setDueOn} />
      </div>
      {problem ? <Problem>{problem.message}</Problem> : null}
      <div className="flex justify-end gap-2 pt-1">
        <Button
          type="button"
          variant="admin-ghost"
          size="admin-lg"
          onClick={onDone}
          className="text-[13px]! font-medium!"
        >
          Cancel
        </Button>
        <SubmitButton pending={pending} disabled={!title.trim()}>
          {step ? "Save" : "Add next step"}
        </SubmitButton>
      </div>
    </form>
  );
}

export function StepRow({
  step,
  today,
  team,
  showPerson,
}: {
  step: Step;
  today: string;
  team: SalesMember[];
  showPerson?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const { pending, save } = useSave();
  const done = Boolean(step.doneAt);
  const late = !done && step.dueOn < today;

  return (
    <li
      className={cn(
        "group flex items-start gap-3 py-2.5",
        pending && "opacity-60",
      )}
    >
      <Checkbox
        checked={done}
        disabled={pending}
        aria-label={
          done ? `Open ${step.title} again` : `Mark ${step.title} done`
        }
        onCheckedChange={() =>
          save(() => tickStep(step.id, !done), {
            notice: done ? "Opened again" : "Done",
            loud: true,
          })
        }
        className="data-[state=checked]:border-gd-green-edge data-[state=checked]:bg-gd-green-edge mt-0.5 border-black/25 bg-white data-[state=checked]:text-white!"
      />
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "text-[13px] leading-5 break-words",
            done ? "text-black/45 line-through" : "font-medium text-black/85",
          )}
        >
          {step.title}
        </p>
        <p className="mt-0.5 flex flex-wrap gap-x-1.5 text-[12px] text-black/55">
          {showPerson ? (
            <>
              <Link
                href={`/sales/people/${step.personId}`}
                className="font-medium text-black/75 underline-offset-4 hover:underline"
              >
                {step.name || "No name"}
              </Link>
              <span>·</span>
            </>
          ) : null}
          <span>
            {step.side === "theirs"
              ? "Promised by them"
              : (step.owner ?? "No owner")}
          </span>
          <span>·</span>
          <span className={cn(late && "font-semibold text-red-700")}>
            {late ? "Overdue, " : ""}
            {dueLabel(step.dueOn, today)}
          </span>
        </p>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="admin-icon"
            size="none"
            type="button"
            aria-label={`Options for ${step.title}`}
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => setEditing(true)}>
            <Pencil />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() =>
              save(() => removeStep(step.id), {
                notice: "Next step removed",
                loud: true,
              })
            }
          >
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Modal
        open={editing}
        onClose={() => setEditing(false)}
        title="Edit next step"
      >
        <StepForm
          personId={step.personId}
          meetingId={step.meetingId}
          step={step}
          team={team}
          today={today}
          defaultWho={null}
          onDone={() => setEditing(false)}
        />
      </Modal>
    </li>
  );
}

export function StepList({
  steps,
  today,
  team,
  empty,
}: {
  steps: Step[];
  today: string;
  team: SalesMember[];
  empty: string;
}) {
  if (!steps.length) return <Nothing>{empty}</Nothing>;
  return (
    <ul className="-my-1 divide-y divide-black/[0.06]">
      {steps.map((step) => (
        <StepRow key={step.id} step={step} today={today} team={team} />
      ))}
    </ul>
  );
}

export function AddStepButton({
  onClick,
  label = "Add",
}: {
  onClick: () => void;
  label?: string;
}) {
  return (
    <Button
      type="button"
      variant="admin-ghost"
      size="admin-xs"
      onClick={onClick}
      className="text-xs! font-medium!"
    >
      <Plus className="size-3.5" />
      {label}
    </Button>
  );
}
