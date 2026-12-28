"use client";

import { useState } from "react";
import { ListChecks, Search, X } from "lucide-react";

import { EmptyState } from "@/components/admin/empty-state";
import { Choose } from "@/components/admin/sales/controls";
import {
  DateRangePicker,
  type DayRange,
} from "@/components/admin/work/date-range";
import { ClientTaskTable } from "@/components/portal/work/client-task-table";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import type { ClientTask } from "@/lib/clients/work";
import { TASK_STATUS_LABEL, TASK_STATUSES } from "@/lib/work/tasks";

export function ClientTasks({
  tasks,
  today,
}: {
  tasks: ClientTask[];
  today: string;
}) {
  const [range, setRange] = useState<DayRange>(null);
  const [person, setPerson] = useState("");
  const [status, setStatus] = useState("");
  const [words, setWords] = useState("");
  const wanted = words.trim().toLowerCase();
  const shown = tasks.filter(
    (task) =>
      (!range || (task.date >= range.from && task.date <= range.to)) &&
      (!person || task.personName === person) &&
      (!status || task.status === status) &&
      `${task.code} ${task.title}`.toLowerCase().includes(wanted),
  );
  const done = shown.filter((task) => task.status === "done").length;
  const names = [...new Set(tasks.flatMap((task) => task.personName ?? []))];
  names.sort((a, b) => a.localeCompare(b));
  const filtered = Boolean(range || person || status || wanted);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-foreground text-2xl leading-7 font-semibold tracking-[-0.035em]">
          Tasks
        </h1>
        <p className="text-muted-foreground mt-0.5 text-[13px] tabular-nums">
          {shown.length === 1 ? "1 task" : `${shown.length} tasks`}, {done} done
        </p>
      </div>

      <section
        data-sales
        aria-label="Filters"
        className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center"
      >
        <DateRangePicker
          className="col-span-2 h-9 sm:w-auto md:h-8"
          range={range}
          today={today}
          onChange={setRange}
        />
        <Choose
          label="Person"
          className="sm:w-auto"
          value={person}
          onChange={setPerson}
          options={[
            { value: "", label: "Everyone" },
            ...names.map((name) => ({ value: name, label: name })),
          ]}
        />
        <Choose
          label="Status"
          className="sm:w-auto"
          value={status}
          onChange={setStatus}
          options={[
            { value: "", label: "Any status" },
            ...TASK_STATUSES.map((item) => ({
              value: item,
              label: TASK_STATUS_LABEL[item],
            })),
          ]}
        />
        <InputGroup className="col-span-2 h-9 bg-white sm:w-56 md:h-8">
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label="Search tasks"
            placeholder="Search tasks"
            value={words}
            maxLength={100}
            onChange={(event) => setWords(event.target.value)}
          />
        </InputGroup>
        {filtered ? (
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className="max-sm:justify-self-start"
            onClick={() => {
              setRange(null);
              setPerson("");
              setStatus("");
              setWords("");
            }}
          >
            <X className="size-3.5" />
            Clear
          </Button>
        ) : null}
      </section>

      {shown.length ? (
        <ClientTaskTable tasks={shown} />
      ) : (
        <EmptyState
          icon={ListChecks}
          title={filtered ? "No tasks match" : "No tasks yet"}
          description={
            filtered
              ? "Try other dates, person or status."
              : "Everything the team works on for you shows up here."
          }
        />
      )}
    </div>
  );
}
