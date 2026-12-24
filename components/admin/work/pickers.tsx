"use client";

import { useState } from "react";
import {
  CalendarDays,
  Check,
  ChevronDown,
  CircleAlert,
  Clock,
  FolderKanban,
  Plus,
  SignalHigh,
  SignalLow,
  SignalMedium,
} from "lucide-react";
import { toast } from "sonner";

import { createProject } from "@/app/(admin)/tasks/actions";
import { Face } from "@/components/admin/work/face";
import { ProjectLogo } from "@/components/admin/work/project-logo";
import { parseDate, serialiseDate } from "@/components/common/form-date-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABEL,
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  dayLabel,
  readHours,
  type TaskPriority,
  type TaskStatus,
  type WorkPerson,
  type WorkProject,
} from "@/lib/work/tasks";

// chip: small, on the task page. field: full width, in a form.
type Look = "chip" | "field";

const LOOK: Record<Look, string> = {
  chip: "h-8 max-w-full gap-1.5 bg-white px-2.5 text-[13px] font-normal shadow-xs hover:bg-white hover:shadow-md aria-expanded:bg-white",
  field:
    "h-10 w-full justify-start gap-2 border-black/[0.09] bg-white px-3 text-[13px] font-normal hover:border-black/20 hover:bg-white aria-expanded:border-black/35 aria-expanded:bg-white md:h-8",
};

function Trigger({
  look,
  label,
  className,
  children,
  ...props
}: React.ComponentProps<typeof Button> & { look: Look; label: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      aria-label={label}
      className={cn(LOOK[look], className)}
      {...props}
    >
      {children}
      <ChevronDown
        className={cn(
          "text-muted-foreground size-3",
          look === "field" && "ml-auto",
        )}
      />
    </Button>
  );
}

const STATUS_DOT: Record<TaskStatus, string> = {
  todo: "bg-[#87928c]",
  in_progress: "bg-blue-600",
  in_review: "bg-amber-500",
  done: "bg-gd-green",
  blocked: "bg-red-600",
};

function StatusDot({ status }: { status: TaskStatus }) {
  return (
    <span
      aria-hidden
      className={cn("size-2 shrink-0 rounded-full", STATUS_DOT[status])}
    />
  );
}

export function StatusMenu({
  look = "chip",
  value,
  onChange,
}: {
  look?: Look;
  value: TaskStatus;
  onChange: (status: TaskStatus) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Trigger look={look} label={`Status: ${TASK_STATUS_LABEL[value]}`}>
          <StatusDot status={value} />
          <span className="font-medium">{TASK_STATUS_LABEL[value]}</span>
        </Trigger>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-44">
        {TASK_STATUSES.map((status) => (
          <DropdownMenuItem key={status} onSelect={() => onChange(status)}>
            <StatusDot status={status} />
            {TASK_STATUS_LABEL[status]}
            {status === value ? <Check className="ml-auto" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const PRIORITY_LOOK: Record<
  TaskPriority,
  { icon: typeof SignalLow; ink: string }
> = {
  low: { icon: SignalLow, ink: "text-black/55" },
  medium: { icon: SignalMedium, ink: "text-blue-700" },
  high: { icon: SignalHigh, ink: "text-amber-700" },
  urgent: { icon: CircleAlert, ink: "text-red-700" },
};

export function PriorityMark({ priority }: { priority: TaskPriority }) {
  const { icon: Icon, ink } = PRIORITY_LOOK[priority];
  return (
    <span className="inline-flex items-center gap-1.5 align-middle whitespace-nowrap">
      <Icon aria-hidden className={cn("size-4 shrink-0", ink)} />
      {TASK_PRIORITY_LABEL[priority]}
    </span>
  );
}

export function PriorityMenu({
  look = "chip",
  value,
  onChange,
}: {
  look?: Look;
  value: TaskPriority;
  onChange: (priority: TaskPriority) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Trigger
          look={look}
          label={`Priority: ${TASK_PRIORITY_LABEL[value]}`}
          className="font-medium"
        >
          <PriorityMark priority={value} />
        </Trigger>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-44">
        {[...TASK_PRIORITIES].reverse().map((priority) => (
          <DropdownMenuItem key={priority} onSelect={() => onChange(priority)}>
            <PriorityMark priority={priority} />
            {priority === value ? <Check className="ml-auto" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PersonName({ person }: { person: WorkPerson }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2 align-middle">
      <Face
        name={person.name}
        photo={person.photo}
        linked={Boolean(person.profileId)}
      />
      <span className="truncate">{person.name}</span>
    </span>
  );
}

export function PersonPick({
  look = "chip",
  label,
  people,
  value,
  onChange,
}: {
  look?: Look;
  label: string;
  people: WorkPerson[];
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const person = people.find((item) => item.id === value) ?? null;
  const pick = (id: string | null) => {
    setOpen(false);
    if (id !== value) onChange(id);
  };

  return (
    <Popover modal={look === "field"} open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Trigger look={look} label={`${label}: ${person?.name ?? "no one"}`}>
          {look === "chip" ? (
            <span className="text-muted-foreground">{label}</span>
          ) : null}
          {person ? (
            <span className="flex min-w-0 font-medium">
              <PersonName person={person} />
            </span>
          ) : (
            <span className="text-muted-foreground">No one</span>
          )}
        </Trigger>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={12} className="w-60 p-0">
        <Command>
          <CommandInput placeholder="Search people" />
          <CommandList>
            <CommandEmpty>No one found</CommandEmpty>
            <CommandGroup>
              <CommandItem
                value="No one"
                data-checked={value === null}
                onSelect={() => pick(null)}
              >
                <span className="text-muted-foreground">No one</span>
              </CommandItem>
              {people.map((item) => (
                <CommandItem
                  key={item.id}
                  value={item.name}
                  data-checked={item.id === value}
                  onSelect={() => pick(item.id)}
                >
                  <PersonName person={item} />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

// A project picker that can also add a new project on the spot.
export function ProjectPick({
  look = "chip",
  projects,
  value,
  onChange,
  onCreated,
}: {
  look?: Look;
  projects: WorkProject[];
  value: string | null;
  onChange: (id: string | null) => void;
  onCreated: (project: WorkProject) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const project = projects.find((item) => item.id === value) ?? null;
  const typed = search.trim();
  const exists = projects.some(
    (item) => item.name.toLowerCase() === typed.toLowerCase(),
  );

  const pick = (id: string | null) => {
    setOpen(false);
    setSearch("");
    if (id !== value) onChange(id);
  };

  function create() {
    setCreating(true);
    createProject(typed)
      .then((result) => {
        setCreating(false);
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        onCreated(result.data);
        pick(result.data.id);
        toast.success(`${result.data.name} added`);
      })
      .catch(() => {
        setCreating(false);
        toast.error("The project was not added. Try again.");
      });
  }

  return (
    <Popover
      modal={look === "field"}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <PopoverTrigger asChild>
        <Trigger look={look} label={`Project: ${project?.name ?? "none"}`}>
          {project ? (
            <ProjectLogo
              name={project.name}
              logo={project.logo}
              logoDark={project.logoDark}
              size="xs"
            />
          ) : (
            <FolderKanban className="text-muted-foreground size-3.5" />
          )}
          <span
            className={cn(
              "truncate",
              project ? "font-medium" : "text-muted-foreground",
            )}
          >
            {project?.name ?? "No project"}
          </span>
        </Trigger>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={12} className="w-64 p-0">
        <Command>
          <CommandInput
            placeholder="Search or add a project"
            value={search}
            onValueChange={setSearch}
          />
          <CommandList>
            <CommandGroup>
              <CommandItem
                value="No project"
                data-checked={value === null}
                onSelect={() => pick(null)}
              >
                <span className="text-muted-foreground">No project</span>
              </CommandItem>
              {projects.map((item) => (
                <CommandItem
                  key={item.id}
                  value={item.name}
                  data-checked={item.id === value}
                  onSelect={() => pick(item.id)}
                >
                  <ProjectLogo
                    name={item.name}
                    logo={item.logo}
                    logoDark={item.logoDark}
                    size="xs"
                  />
                  {item.name}
                </CommandItem>
              ))}
              {typed && !exists ? (
                <CommandItem
                  value={`add ${typed}`}
                  disabled={creating}
                  onSelect={create}
                  forceMount
                >
                  {creating ? <Spinner /> : <Plus />}
                  Add &ldquo;{typed}&rdquo;
                </CommandItem>
              ) : null}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function DatePick({
  look = "chip",
  value,
  onChange,
}: {
  look?: Look;
  value: string;
  onChange: (day: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const date = parseDate(value);
  const text = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? dayLabel(value)
    : "Pick a date";

  return (
    <Popover modal={look === "field"} open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Trigger look={look} label={`Date: ${text}`}>
          <CalendarDays className="text-muted-foreground size-3.5" />
          <span className="font-medium">{text}</span>
        </Trigger>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={12}
        className="w-auto p-0"
      >
        <Calendar
          mode="single"
          selected={date}
          defaultMonth={date}
          weekStartsOn={1}
          onSelect={(next) => {
            const day = serialiseDate(next);
            setOpen(false);
            if (day && day !== value) onChange(day);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

export function HoursInput({
  id,
  value,
  onChange,
  onEnter,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onEnter?: () => void;
}) {
  return (
    <InputGroup className="h-10 bg-white md:h-8">
      <InputGroupInput
        id={id}
        aria-label="Expected hours"
        inputMode="decimal"
        autoComplete="off"
        maxLength={7}
        placeholder="How many"
        value={value}
        aria-invalid={readHours(value) === undefined}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || !onEnter) return;
          event.preventDefault();
          onEnter();
        }}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupText className="text-xs">hours</InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  );
}

const USUAL_HOURS = [1, 2, 4, 8, 16, 40];

export function HoursPick({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (hours: number | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");

  const pick = (hours: number | null) => {
    setOpen(false);
    if (hours !== value) onChange(hours);
  };

  function toggle(next: boolean) {
    if (next) {
      setText(value === null ? "" : String(value));
      setOpen(true);
      return;
    }
    const hours = readHours(text);
    pick(hours === undefined ? value : hours);
  }

  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverTrigger asChild>
        <Trigger
          look="chip"
          label={`Expected hours: ${value === null ? "not set" : value}`}
        >
          <Clock className="text-muted-foreground size-3.5" />
          <span className="text-muted-foreground">Expected hours</span>
          <span
            className={cn(
              "tabular-nums",
              value === null ? "text-muted-foreground" : "font-medium",
            )}
          >
            {value === null ? "Not set" : `${value}h`}
          </span>
        </Trigger>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={12}
        className="w-60 gap-2 p-2"
      >
        <HoursInput
          value={text}
          onChange={setText}
          onEnter={() => {
            const hours = readHours(text);
            if (hours !== undefined) pick(hours);
          }}
        />
        <div className="grid grid-cols-3 gap-1">
          {USUAL_HOURS.map((hours) => (
            <Button
              key={hours}
              type="button"
              variant={hours === value ? "secondary" : "ghost"}
              size="sm"
              className="tabular-nums"
              onClick={() => pick(hours)}
            >
              {hours}h
            </Button>
          ))}
        </div>
        {value === null ? null : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={() => pick(null)}
          >
            Clear
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
