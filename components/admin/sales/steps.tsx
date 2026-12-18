"use client";

import Link from "next/link";
import { Fragment, useRef, useState } from "react";
import {
  CalendarPlus,
  ChevronDown,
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
import { Panel, Problem, SubmitButton } from "@/components/admin/sales/parts";
import { TextField } from "@/components/admin/sales/person-fields";
import { DateField } from "@/components/admin/sales/stage-dialog";
import { useSave } from "@/components/admin/sales/use-save";
import { parseDate, serialiseDate } from "@/components/common/form-date-picker";
import { FormSelect } from "@/components/common/form-select";
import { Field } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { FOCUS_RING } from "@/lib/admin-ui";
import {
  dueLabel,
  followTitle,
  isFollowUp,
  shortDay,
  STEP_LABEL,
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
              ...(isFollowUp(step)
                ? []
                : [
                    {
                      value: THEIRS,
                      label: `${step.name || "The lead"} (lead)`,
                    },
                  ]),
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
  const parts = [
    showPerson ? (
      <Link
        key="name"
        href={`/sales/people/${step.personId}`}
        className="font-medium text-black/75 underline-offset-4 hover:underline"
      >
        {step.name || "No name"}
      </Link>
    ) : null,
    isFollowUp(step) && step.title !== followTitle(step) ? (
      <span key="number">{followTitle(step)}</span>
    ) : null,
    showPerson && step.parent ? (
      <span key="parent" title={step.parent} className="max-w-64 truncate">
        For: {step.parent}
      </span>
    ) : null,
    who ? <span key="who">{who}</span> : null,
    step.dueOn ? (
      <span key="due" className={cn(late && "font-semibold text-red-700")}>
        {late ? "Overdue, " : "Due "}
        {dueLabel(step.dueOn, today)}
      </span>
    ) : null,
  ].filter((part) => part !== null);
  if (!parts.length) return null;
  return (
    <p className="mt-0.5 flex flex-wrap gap-x-1.5 text-[12px] text-black/55">
      {parts.map((part, index) => (
        <Fragment key={part.key}>
          {index ? <span aria-hidden>·</span> : null}
          {part}
        </Fragment>
      ))}
    </p>
  );
}

function StepTitle({ step }: { step: Step }) {
  const [draft, setDraft] = useState<string | null>(null);
  const dropped = useRef(false);
  const { pending, save } = useSave();
  const done = Boolean(step.doneAt);
  const follow = isFollowUp(step);

  const commit = () => {
    if (draft === null || dropped.current) return;
    const title = draft.trim() || (follow ? followTitle(step) : step.title);
    if (title === step.title) {
      setDraft(null);
      return;
    }
    save(
      () =>
        saveStep({
          id: step.id,
          personId: step.personId,
          meetingId: step.meetingId,
          title,
          who: step.side === "theirs" ? THEIRS : step.ownerId,
          dueOn: step.dueOn,
        }),
      { loud: true, done: () => setDraft(null) },
    );
  };

  if (draft !== null)
    return (
      <Input
        variant="admin-sm"
        aria-label={`${labelOf(step)} title`}
        value={draft}
        placeholder={follow ? followTitle(step) : undefined}
        maxLength={300}
        autoFocus
        readOnly={pending}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
          if (event.key === "Escape") {
            event.stopPropagation();
            dropped.current = true;
            setDraft(null);
          }
        }}
        className="-my-1 -ml-2 h-7 w-[calc(100%+0.5rem)] px-2 text-[13px] md:text-[13px]"
      />
    );

  return (
    <Button
      type="button"
      variant="bare"
      size="none"
      title="Click to edit"
      onClick={() => {
        dropped.current = false;
        setDraft(step.title);
      }}
      className={cn(
        "-ml-[5px] inline rounded px-1 text-left text-[13px]! leading-5 break-words whitespace-normal hover:bg-black/[0.05]",
        FOCUS_RING,
        done
          ? "font-normal! text-black/45 line-through"
          : "font-medium! text-black/85",
      )}
    >
      {follow ? (
        <Repeat
          aria-hidden
          className={cn(
            "mr-1.5 inline size-3.5 -translate-y-px",
            done ? "text-black/35" : "text-gd-green-deep",
          )}
        />
      ) : null}
      {step.title}
    </Button>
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
  const follow = isFollowUp(step);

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
    <div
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
        <div className="text-[13px] leading-5">
          <StepTitle step={step} />
        </div>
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
    </div>
  );
}

type Group = { id: string; top: Step | null; follows: Step[] };

function groupSteps(steps: Step[]) {
  const groups = new Map<string, Group>();
  for (const step of steps) {
    const id = step.parentId ?? step.id;
    const group = groups.get(id) ?? { id, top: null, follows: [] };
    if (step.parentId) group.follows.push(step);
    else group.top = step;
    groups.set(id, group);
  }
  for (const group of groups.values())
    group.follows.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
  return [...groups.values()];
}

function StepThread({
  group,
  today,
  team,
}: {
  group: Group;
  today: string;
  team: SalesMember[];
}) {
  const { top, follows } = group;
  const [shown, setShown] = useState(false);
  const finished = Boolean(top?.doneAt) && follows.every((step) => step.doneAt);
  return (
    <li>
      {top ? <StepRow step={top} today={today} team={team} /> : null}
      {follows.length ? (
        <Collapsible open={!finished || shown} onOpenChange={setShown}>
          {finished ? (
            <CollapsibleTrigger asChild>
              <Button
                type="button"
                variant="bare"
                size="none"
                className={cn(
                  "group/fold -mt-1.5 mb-2 ml-6 gap-1 rounded px-1 text-[12px]! font-medium! text-black/50 hover:text-black",
                  FOCUS_RING,
                )}
              >
                {follows.length === 1
                  ? "1 follow up done"
                  : `${follows.length} follow ups done`}
                <ChevronDown className="size-3.5 transition-transform duration-150 group-data-[state=open]/fold:rotate-180" />
              </Button>
            </CollapsibleTrigger>
          ) : null}
          <CollapsibleContent>
            <ul
              aria-label={top ? `Follow ups for ${top.title}` : "Follow ups"}
              className="mb-2 ml-2 border-l border-black/15 pl-4"
            >
              {follows.map((step) => (
                <li key={step.id} className="[&>div]:py-1.5">
                  <StepRow step={step} today={today} team={team} />
                </li>
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </li>
  );
}

function QuickAdd({
  personId,
  meetingId,
  today,
}: {
  personId: string;
  meetingId: string | null;
  today: string;
}) {
  const [title, setTitle] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [picking, setPicking] = useState(false);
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
              dueOn: dueOn || null,
            }),
          {
            done: () => {
              setTitle("");
              setDueOn("");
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
        <Popover open={picking} onOpenChange={setPicking}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="admin-secondary"
              size="admin"
              title="Due date"
              aria-label={dueOn ? `Due ${shortDay(dueOn)}` : "Due date"}
              className={cn(
                "shrink-0 px-3 text-[12.5px]! tabular-nums",
                dueOn &&
                  "border-gd-green-edge bg-gd-green/15 text-gd-green-ink hover:text-gd-green-ink",
              )}
            >
              {dueOn ? shortDay(dueOn) : <CalendarPlus className="size-4" />}
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            collisionPadding={12}
            className="w-auto gap-0 p-0"
          >
            <Calendar
              mode="single"
              selected={parseDate(dueOn)}
              defaultMonth={parseDate(dueOn || today)}
              disabled={{ before: parseDate(today) as Date }}
              onSelect={(date) => {
                setDueOn(serialiseDate(date));
                setPicking(false);
                field.current?.focus();
              }}
            />
          </PopoverContent>
        </Popover>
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
        steps.length ? (
          <span className="text-[12px] text-black/50 tabular-nums">
            {open ? `${open} open` : "All done"}
          </span>
        ) : null
      }
    >
      <QuickAdd personId={personId} meetingId={meetingId} today={today} />
      {steps.length ? (
        <ul className="-my-1 divide-y divide-black/[0.06]">
          {groupSteps(steps).map((group) => (
            <StepThread
              key={group.id}
              group={group}
              today={today}
              team={team}
            />
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}
