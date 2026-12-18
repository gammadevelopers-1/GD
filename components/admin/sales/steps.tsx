"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import {
  Bell,
  MoreHorizontal,
  Pencil,
  Plus,
  Repeat,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { removeStep, saveStep, tickStep } from "@/app/(admin)/sales/actions";
import { Modal } from "@/components/admin/projects/modal";
import {
  Nothing,
  Panel,
  Problem,
  SubmitButton,
} from "@/components/admin/sales/parts";
import { TextField } from "@/components/admin/sales/person-fields";
import { RemindButton } from "@/components/admin/sales/remind";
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
import { Input } from "@/components/ui/input";
import {
  dueLabel,
  STEP_LABEL,
  stepTitle,
  weekdayDate,
} from "@/lib/sales/status";
import type { SalesMember, Step, Ticked } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const THEIRS = "theirs";

const labelOf = (step: Step) => STEP_LABEL[step.kind ?? "task"];

const doneText = (answer: Ticked | null) =>
  answer?.next?.dueOn
    ? `Done, next follow up ${weekdayDate(answer.next.dueOn)}`
    : answer?.last
      ? "Done, that was the last follow up"
      : "Done";

export function StepForm({
  step,
  team,
  onDone,
}: {
  step: Step;
  team: SalesMember[];
  onDone: () => void;
}) {
  const [title, setTitle] = useState(step.title);
  const [who, setWho] = useState(
    step.side === "theirs" ? THEIRS : (step.ownerId ?? ""),
  );
  const [dueOn, setDueOn] = useState(step.dueOn ?? "");
  const { pending, problem, save } = useSave();
  const people = team.some((member) => member.id === step.ownerId)
    ? team
    : step.ownerId
      ? [...team, { id: step.ownerId, name: step.owner ?? "Someone" }]
      : team;

  return (
    <form
      className="space-y-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        save(
          () =>
            saveStep({
              id: step.id,
              personId: step.personId,
              meetingId: step.meetingId,
              title,
              who: who || null,
              dueOn: dueOn || null,
            }),
          { notice: `${labelOf(step)} saved`, done: onDone },
        );
      }}
    >
      <TextField
        id="step-title"
        label={labelOf(step)}
        value={title}
        onChange={setTitle}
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
              ...people.map((member) => ({
                value: member.id,
                label: member.name,
              })),
              { value: THEIRS, label: `${step.name || "The lead"} (lead)` },
            ]}
          />
        </Field>
        <div className="flex items-end gap-1.5">
          <div className="min-w-0 flex-1">
            <DateField label="Due" value={dueOn} onChange={setDueOn} />
          </div>
          {dueOn ? (
            <Button
              type="button"
              variant="admin-icon"
              size="none"
              aria-label="No due date"
              onClick={() => setDueOn("")}
              className="mb-0.5 size-9"
            >
              <X className="size-4" />
            </Button>
          ) : null}
        </div>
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
          Save
        </SubmitButton>
      </div>
    </form>
  );
}

function StepMeta({
  step,
  today,
  showPerson,
}: {
  step: Step;
  today: string;
  showPerson?: boolean;
}) {
  const done = Boolean(step.doneAt);
  const late = !done && step.dueOn !== null && step.dueOn < today;
  const who =
    step.side !== "theirs"
      ? step.owner
      : showPerson
        ? "Their side"
        : `${step.name || "The lead"} (lead)`;
  if (!showPerson && !who && !step.dueOn) return null;
  return (
    <p className="mt-0.5 flex flex-wrap gap-x-1.5 text-[12px] text-black/55">
      {showPerson ? (
        step.kind === "follow_up" ? (
          <span>{step.title}</span>
        ) : (
          <Link
            href={`/sales/people/${step.personId}`}
            className="font-medium text-black/75 underline-offset-4 hover:underline"
          >
            {step.name || "No name"}
          </Link>
        )
      ) : null}
      {who ? (
        <>
          {showPerson ? <span>·</span> : null}
          <span>{who}</span>
        </>
      ) : null}
      {step.dueOn ? (
        <>
          {showPerson || who ? <span>·</span> : null}
          <span className={cn(late && "font-semibold text-red-700")}>
            {late ? "Overdue, " : "Due "}
            {dueLabel(step.dueOn, today)}
          </span>
        </>
      ) : null}
    </p>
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
  const follow = step.kind === "follow_up";
  const Icon = follow ? Repeat : step.kind === "reminder" ? Bell : null;

  const reopen = () =>
    save(() => tickStep(step.id, false), {
      notice: "Opened again",
      loud: true,
    });
  const finish = () =>
    save(() => tickStep(step.id, true), {
      loud: true,
      done: (answer) =>
        toast.success(doneText(answer), {
          action: { label: "Undo", onClick: reopen },
        }),
    });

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
        onCheckedChange={() => (done ? reopen() : finish())}
        className="data-[state=checked]:border-gd-green-edge data-[state=checked]:bg-gd-green-edge mt-0.5 border-black/25 bg-white data-[state=checked]:text-white!"
      />
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "text-[13px] leading-5 break-words",
            done ? "text-black/45 line-through" : "font-medium text-black/85",
          )}
        >
          {Icon ? (
            <Icon
              aria-label={labelOf(step)}
              className={cn(
                "mr-1.5 inline size-3.5 -translate-y-px",
                done ? "text-black/35" : "text-gd-green-deep",
              )}
            />
          ) : null}
          {showPerson && follow ? (
            <Link
              href={`/sales/people/${step.personId}`}
              className="underline-offset-4 hover:underline"
            >
              {stepTitle(step)}
            </Link>
          ) : (
            step.title
          )}
        </p>
        <StepMeta step={step} today={today} showPerson={showPerson} />
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="admin-icon"
            size="none"
            type="button"
            aria-label={`Options for ${step.title}`}
            className="-my-1"
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setEditing(true)}>
            <Pencil />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() =>
              save(() => removeStep(step.id), {
                notice: follow
                  ? "Follow ups stopped"
                  : `${labelOf(step)} deleted`,
                loud: true,
              })
            }
          >
            <Trash2 />
            {follow && !done ? "Stop follow ups" : "Delete"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Modal
        open={editing}
        onClose={() => setEditing(false)}
        title={`Edit ${labelOf(step).toLowerCase()}`}
      >
        <StepForm
          key={editing ? "open" : "closed"}
          step={step}
          team={team}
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
  if (!steps.length) return empty ? <Nothing>{empty}</Nothing> : null;
  return (
    <ul className="-my-1 divide-y divide-black/[0.06]">
      {steps.map((step) => (
        <StepRow key={step.id} step={step} today={today} team={team} />
      ))}
    </ul>
  );
}

function QuickAdd({
  personId,
  meetingId,
}: {
  personId: string;
  meetingId: string | null;
}) {
  const [title, setTitle] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const { pending, problem, save } = useSave();

  return (
    <form
      className="mb-2"
      onSubmit={(event) => {
        event.preventDefault();
        const text = title.trim();
        if (!text || pending) return;
        save(
          () =>
            saveStep({
              id: null,
              personId,
              meetingId,
              title: text,
              who: null,
              dueOn: null,
            }),
          {
            done: () => {
              setTitle("");
              field.current?.focus();
            },
          },
        );
      }}
    >
      <div className="flex gap-2">
        <Input
          ref={field}
          variant="admin"
          aria-label="New action item"
          placeholder="Add an action item"
          value={title}
          maxLength={300}
          onChange={(event) => setTitle(event.target.value)}
        />
        <Button
          type="submit"
          variant="admin-secondary"
          size="admin"
          aria-label="Add action item"
          disabled={pending || !title.trim()}
          className="shrink-0 px-3"
        >
          <Plus className="size-4" />
        </Button>
      </div>
      {problem ? <Problem className="mt-2">{problem.message}</Problem> : null}
    </form>
  );
}

export function ActionItems({
  steps,
  personId,
  meetingId,
  team,
  today,
}: {
  steps: Step[];
  personId: string;
  meetingId: string | null;
  team: SalesMember[];
  today: string;
}) {
  const open = steps.filter((step) => !step.doneAt).length;
  return (
    <Panel
      title="Action items"
      action={
        <span className="flex items-center gap-2">
          {steps.length ? (
            <span className="text-[12px] text-black/50 tabular-nums">
              {open ? `${open} open` : "All done"}
            </span>
          ) : null}
          <RemindButton
            personId={personId}
            meetingId={meetingId}
            today={today}
          />
        </span>
      }
    >
      <QuickAdd personId={personId} meetingId={meetingId} />
      <StepList steps={steps} today={today} team={team} empty="" />
    </Panel>
  );
}
