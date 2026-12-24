"use client";

import { useState } from "react";
import { toast } from "sonner";

import type { TaskInput } from "@/app/(admin)/tasks/actions";
import { Fields, useCanChange } from "@/components/admin/can-change";
import { Field } from "@/components/admin/work/fields";
import {
  DatePick,
  HoursInput,
  PersonPick,
  PriorityMenu,
  ProjectPick,
  StatusMenu,
} from "@/components/admin/work/pickers";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, INPUT } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";
import {
  readHours,
  taskCode,
  weekLabel,
  type TaskPriority,
  type TaskStatus,
  type WorkPerson,
  type WorkProject,
  type WorkTask,
} from "@/lib/work/tasks";

export type TaskFormState = { key: number; task?: WorkTask; start: TaskStart };

export type TaskStart = Pick<
  WorkTask,
  | "title"
  | "description"
  | "projectId"
  | "personId"
  | "managerId"
  | "date"
  | "status"
  | "priority"
  | "expectedHours"
>;

export type SaveTask = (
  input: TaskInput & TaskStart,
  projects: WorkProject[],
  task?: WorkTask,
) => void;

export function TaskDialog({
  open,
  onOpenChange,
  form,
  note = "Files, links, keys and the chat are on the task's own page.",
  ...rest
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  people: WorkPerson[];
  projects: WorkProject[];
  // Has a task when changing one.
  form: TaskFormState | null;
  note?: string | null;
  onSave: SaveTask;
}) {
  const canChange = useCanChange();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[92dvh] overflow-y-auto sm:max-w-lg"
        {...(note ? null : { "aria-describedby": undefined })}
      >
        <DialogHeader>
          <DialogTitle>
            {form?.task
              ? `${canChange ? "Edit " : ""}${taskCode(form.task.number)}`
              : "New task"}
          </DialogTitle>
          {note ? <DialogDescription>{note}</DialogDescription> : null}
        </DialogHeader>
        {form ? (
          <TaskForm
            {...rest}
            key={form.key}
            task={form.task}
            start={form.start}
            onDone={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function TaskForm({
  people,
  projects: known,
  task,
  start,
  onSave,
  onDone,
}: {
  people: WorkPerson[];
  projects: WorkProject[];
  task?: WorkTask;
  start: TaskStart;
  onSave: SaveTask;
  onDone: () => void;
}) {
  const canChange = useCanChange();
  const [made, setMade] = useState<WorkProject[]>([]);
  const projects = [
    ...known,
    ...made.filter((item) => !known.some(({ id }) => id === item.id)),
  ].sort((a, b) => a.name.localeCompare(b.name));
  const [title, setTitle] = useState(start.title);
  const [description, setDescription] = useState(start.description);
  const [projectId, setProjectId] = useState(start.projectId);
  const [personId, setPersonId] = useState(start.personId);
  const [managerId, setManagerId] = useState(start.managerId);
  const [date, setDate] = useState(start.date);
  const [status, setStatus] = useState<TaskStatus>(start.status);
  const [priority, setPriority] = useState<TaskPriority>(start.priority);
  const [hours, setHours] = useState(
    start.expectedHours === null ? "" : String(start.expectedHours),
  );

  function save(keepOpen: boolean) {
    const expectedHours = readHours(hours);
    if (expectedHours === undefined) {
      toast.error("Expected hours should be a number, like 4 or 1.5.");
      return;
    }
    const input = {
      title,
      description,
      projectId,
      personId,
      managerId,
      date,
      status,
      priority,
      expectedHours,
    };
    onSave(input, projects, task);
    if (keepOpen) {
      setTitle("");
      setDescription("");
      setHours("");
    } else onDone();
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (title.trim()) save(false);
      }}
    >
      {/* View-only people read it here but can not change it. */}
      <Fields className="grid gap-4">
        <Field label="Title" htmlFor="task-title">
          <input
            id="task-title"
            autoFocus
            className={cn(INPUT, "h-10 md:h-8")}
            placeholder="What needs doing"
            value={title}
            maxLength={200}
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>

        <Field label="Description" htmlFor="task-description">
          <textarea
            id="task-description"
            rows={3}
            className={cn(INPUT, "max-h-48 resize-y py-2 leading-5")}
            placeholder="What done looks like"
            value={description}
            maxLength={20000}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Assigned to">
            <PersonPick
              look="field"
              label="Assigned to"
              people={people}
              value={personId}
              onChange={setPersonId}
            />
          </Field>
          <Field label="Manager">
            <PersonPick
              look="field"
              label="Manager"
              people={people}
              value={managerId}
              onChange={setManagerId}
            />
          </Field>
          <Field label="Project">
            <ProjectPick
              look="field"
              projects={projects}
              value={projectId}
              onChange={setProjectId}
              onCreated={(project) => setMade((list) => [...list, project])}
            />
          </Field>
          <Field label={`Date, ${weekLabel(date)}`}>
            <DatePick look="field" value={date} onChange={setDate} />
          </Field>
          <Field label="Priority">
            <PriorityMenu
              look="field"
              value={priority}
              onChange={setPriority}
            />
          </Field>
          <Field label="Expected hours" htmlFor="task-hours">
            <HoursInput id="task-hours" value={hours} onChange={setHours} />
          </Field>
          <Field label="Status">
            <StatusMenu look="field" value={status} onChange={setStatus} />
          </Field>
        </div>
      </Fields>

      {canChange ? (
        <DialogFooter className="gap-2 sm:gap-2">
          {task ? (
            <button
              type="button"
              className={cn(BUTTON_SECONDARY, "h-10 md:h-8")}
              onClick={onDone}
            >
              Cancel
            </button>
          ) : (
            <button
              type="button"
              className={cn(BUTTON_SECONDARY, "h-10 md:h-8")}
              disabled={!title.trim()}
              onClick={() => save(true)}
            >
              Save and add another
            </button>
          )}
          <button
            type="submit"
            className={cn(BUTTON_PRIMARY, "h-10 md:h-8")}
            disabled={!title.trim()}
          >
            Save task
          </button>
        </DialogFooter>
      ) : null}
    </form>
  );
}
