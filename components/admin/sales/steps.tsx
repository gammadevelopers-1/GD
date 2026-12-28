"use client";

import { Fragment, useRef, useState } from "react";
import {
  CalendarClock,
  CalendarPlus,
  ChevronDown,
  Pencil,
  Plus,
  Repeat,
  Trash2,
  X,
} from "lucide-react";

import { useCanChange, useTab, WriteOnly } from "@/components/admin/can-change";
import { RowActions } from "@/components/admin/row-actions";
import { moveStep, removeStep, saveStep } from "@/app/(admin)/sales/actions";
import { ask } from "@/components/admin/sales/ask";
import {
  Nothing,
  Panel,
  Problem,
  SubmitButton,
  RING,
} from "@/components/admin/sales/parts";
import { TextField } from "@/components/admin/sales/person-fields";
import { DateField } from "@/components/admin/sales/stage-dialog";
import { useSave } from "@/components/admin/sales/use-save";
import { useTick } from "@/components/admin/sales/use-tick";
import { parseDate, serialiseDate } from "@/components/common/form-date-picker";
import { HoverLink } from "@/components/admin/link-wait";
import { rowOpen } from "@/components/admin/row-open";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Calendar } from "@/components/ui/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Choose,
  FormDialog,
  FormField,
} from "@/components/admin/sales/controls";
import { DialogFooter } from "@/components/ui/dialog";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  dueLabel,
  followTitle,
  isFollowUp,
  shortDay,
  STEP_LABEL,
} from "@/lib/sales/status";
import type { SalesMember, Step } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const THEIRS = "theirs";

const labelOf = (step: Step) => STEP_LABEL[step.kind ?? "task"];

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
              was: step.ownerId,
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
        <FormField label="Who">
          <Choose
            label="Who"
            value={who}
            onChange={setWho}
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
        </FormField>
        <div className="flex items-end gap-1.5">
          <div className="min-w-0 flex-1">
            <DateField label="Due" value={dueOn} onChange={setDueOn} />
          </div>
          {dueOn ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-lg"
              aria-label="No due date"
              onClick={() => setDueOn("")}
            >
              <X className="size-4" />
            </Button>
          ) : null}
        </div>
      </div>
      {problem ? <Problem>{problem.message}</Problem> : null}
      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onDone}>
          Cancel
        </Button>
        <SubmitButton pending={pending} disabled={!title.trim()}>
          Save
        </SubmitButton>
      </DialogFooter>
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
      <HoverLink
        key="name"
        data-open
        href={`/sales/people/${step.personId}`}
        className="text-foreground font-medium underline-offset-4 hover:underline"
      >
        {step.name || "No name"}
      </HoverLink>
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
    showPerson && step.kind === "send" && step.sendTo ? (
      <span key="to" className="max-w-56 truncate">
        To {step.sendTo}
      </span>
    ) : null,
    step.dueOn ? (
      <span key="due" className={cn(late && "text-destructive font-semibold")}>
        {late ? "Overdue, " : "Due "}
        {dueLabel(step.dueOn, today)}
      </span>
    ) : null,
  ].filter((part) => part !== null);
  if (!parts.length) return null;
  return (
    <p className="text-muted-foreground mt-0.5 flex flex-wrap gap-x-1.5 text-xs">
      {parts.map((part, index) => (
        <Fragment key={part.key}>
          {index ? <span aria-hidden>·</span> : null}
          {part}
        </Fragment>
      ))}
    </p>
  );
}

function StepTitle({ step, done }: { step: Step; done: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const dropped = useRef(false);
  const { pending, save } = useSave();
  const canChange = useCanChange();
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
          was: step.ownerId,
          dueOn: step.dueOn,
        }),
      { loud: true, done: () => setDraft(null) },
    );
  };

  if (draft !== null)
    return (
      <Input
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
        className="-my-1 -ml-2 h-7 w-[calc(100%+0.5rem)] px-2"
      />
    );

  return (
    <Button
      type="button"
      variant="bare"
      size="none"
      title={canChange ? "Click to edit" : undefined}
      disabled={!canChange}
      onClick={() => {
        dropped.current = false;
        setDraft(step.title);
      }}
      className={cn(
        "hover:bg-muted -ml-[5px] inline rounded px-1 text-left text-sm! leading-5 break-words whitespace-normal disabled:opacity-100",
        RING,
        done
          ? "text-muted-foreground font-normal! line-through"
          : "text-foreground font-medium!",
      )}
    >
      {follow ? (
        <Repeat
          aria-hidden
          className={cn(
            "mr-1.5 inline size-3.5 -translate-y-px",
            done ? "text-muted-foreground" : "text-gd-green-deep",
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
  const canChange = useCanChange();
  const calendar = useTab("sales_calendar");
  const { pending: saving, save } = useSave();
  const { pending: ticking, done, finish, reopen } = useTick(step);
  const pending = saving || ticking;
  const follow = isFollowUp(step);
  const move = (date: string) =>
    save(() => moveStep(step.id, date), {
      notice: `Moved to ${shortDay(date)}`,
      loud: true,
    });

  return (
    <div
      {...(showPerson ? rowOpen : null)}
      className={cn(
        "group flex items-start gap-3 py-2.5 transition-opacity duration-150",
        showPerson && "cursor-pointer",
        pending && "opacity-70",
      )}
    >
      <Checkbox
        checked={done}
        disabled={pending || !canChange}
        aria-label={
          done ? `Open ${step.title} again` : `Mark ${step.title} done`
        }
        onCheckedChange={() => (done ? reopen() : finish())}
        className="mt-0.5"
      />
      <div
        className={cn(
          "flex min-w-0 flex-1 gap-x-3 gap-y-2",
          // On the page of a lead the panel is narrow, so the buttons go below.
          !showPerson && "flex-col",
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="text-sm leading-5">
            <StepTitle step={step} done={done} />
          </div>
          <StepMeta step={step} today={today} showPerson={showPerson} />
        </div>
        <WriteOnly>
          <div
            className={cn(
              "flex shrink-0 items-center gap-1.5 self-start",
              showPerson && "-my-1",
            )}
          >
            {done ? null : step.kind === "send" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10 bg-white md:h-8"
                onClick={() => ask({ kind: "send", step })}
              >
                Send
              </Button>
            ) : step.kind === "rebook" && calendar.change ? (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="h-10 bg-white md:h-8"
              >
                <HoverLink href={`/sales/calendar?person=${step.personId}`}>
                  New time
                </HoverLink>
              </Button>
            ) : null}
            {done ? null : (
              <MoveDay
                step={step}
                today={today}
                disabled={pending}
                onMove={move}
              />
            )}
            <RowActions
              name={step.title}
              keep={showPerson ? 0 : 2}
              actions={[
                { label: "Edit", icon: Pencil, run: () => setEditing(true) },
                {
                  label: follow && !done ? "Stop follow ups" : "Delete",
                  icon: Trash2,
                  danger: true,
                  run: () =>
                    save(() => removeStep(step.id), {
                      notice: follow
                        ? "Follow ups stopped"
                        : `${labelOf(step)} deleted`,
                      loud: true,
                    }),
                },
              ]}
            />
          </div>
        </WriteOnly>
      </div>
      <FormDialog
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
      </FormDialog>
    </div>
  );
}

function MoveDay({
  step,
  today,
  disabled,
  onMove,
}: {
  step: Step;
  today: string;
  disabled: boolean;
  onMove: (date: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={disabled}
          aria-label={`Move ${step.title} to another day`}
          title="Move to another day"
          className="text-muted-foreground size-10 md:size-8"
        >
          <CalendarClock />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={12} className="w-auto p-0">
        <Calendar
          mode="single"
          selected={parseDate(step.dueOn ?? "")}
          defaultMonth={parseDate(
            step.dueOn && step.dueOn > today ? step.dueOn : today,
          )}
          disabled={{ before: parseDate(today) as Date }}
          onSelect={(date) => {
            setOpen(false);
            if (date) onMove(serialiseDate(date));
          }}
        />
      </PopoverContent>
    </Popover>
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
                variant="ghost"
                size="xs"
                className="group/fold text-muted-foreground -mt-1.5 mb-2 ml-5"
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
              className="border-border mb-2 ml-2 border-l pl-4"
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
      <InputGroup className="h-9 bg-white md:h-8">
        <InputGroupInput
          ref={field}
          aria-label="New action item"
          placeholder="Add an action item"
          value={title}
          maxLength={300}
          onChange={(event) => setTitle(event.target.value)}
        />
        <InputGroupAddon align="inline-end">
          <Popover open={picking} onOpenChange={setPicking}>
            <PopoverTrigger asChild>
              <InputGroupButton
                variant={dueOn ? "secondary" : "ghost"}
                title="Due date"
                aria-label={dueOn ? `Due ${shortDay(dueOn)}` : "Due date"}
                className="tabular-nums"
              >
                <CalendarPlus />
                {dueOn ? shortDay(dueOn) : null}
              </InputGroupButton>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              collisionPadding={12}
              className="w-auto p-0"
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
          <InputGroupButton
            type="submit"
            variant="secondary"
            size="icon-xs"
            aria-label="Add action item"
            disabled={pending}
          >
            {pending ? <Spinner /> : <Plus />}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {problem ? <Problem className="mt-2">{problem.message}</Problem> : null}
    </form>
  );
}

export function ActionItems({
  soft,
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
  soft?: boolean;
}) {
  const canChange = useCanChange();
  const open = steps.filter((step) => !step.doneAt).length;
  return (
    <Panel
      soft={soft}
      title="Action items"
      action={
        steps.length ? (
          <span className="text-muted-foreground text-xs tabular-nums">
            {open ? `${open} open` : "All done"}
          </span>
        ) : null
      }
    >
      <WriteOnly>
        <QuickAdd personId={personId} meetingId={meetingId} today={today} />
      </WriteOnly>
      {steps.length ? (
        <ul className="divide-border -my-1 divide-y">
          {groupSteps(steps).map((group) => (
            <StepThread
              key={group.id}
              group={group}
              today={today}
              team={team}
            />
          ))}
        </ul>
      ) : canChange ? null : (
        <Nothing>None yet.</Nothing>
      )}
    </Panel>
  );
}
