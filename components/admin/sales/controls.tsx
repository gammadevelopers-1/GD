"use client";

import { useState } from "react";
import { format } from "date-fns";
import { CalendarDays, Clock } from "lucide-react";

import { Problem } from "@/components/admin/sales/parts";
import { parseDate, serialiseDate } from "@/components/common/form-date-picker";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel, FieldTitle } from "@/components/ui/field";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { clockAt, clockLabel } from "@/lib/sales/week";
import { cn } from "@/lib/utils";

export function FormField({
  label,
  htmlFor,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Field className={cn("min-w-0", className)}>
      {htmlFor ? (
        <FieldLabel htmlFor={htmlFor}>{label}</FieldLabel>
      ) : (
        <FieldTitle>{label}</FieldTitle>
      )}
      {children}
    </Field>
  );
}

export type Option = { value: string; label: React.ReactNode };

const EMPTY = "__empty__";

export function Choose({
  id,
  label,
  value,
  onChange,
  options,
  disabled,
  className,
}: {
  id?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Select
      value={value || EMPTY}
      disabled={disabled}
      onValueChange={(next) => {
        if (next) onChange(next === EMPTY ? "" : next);
      }}
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        className={cn(
          "w-full data-[size=default]:h-9 md:data-[size=default]:h-8",
          className,
        )}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent
        position="popper"
        align="start"
        collisionPadding={12}
        className="max-h-[min(20rem,var(--radix-select-content-available-height))]"
      >
        <SelectGroup>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value || EMPTY}>
              {option.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

export function DatePicker({
  label,
  value,
  onChange,
  from,
  to,
  placeholder = "Pick a date",
}: {
  label: string;
  from?: string;
  to?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const date = parseDate(value);
  const text = date
    ? format(
        date,
        date.getFullYear() === new Date().getFullYear()
          ? "EEE d MMM"
          : "d MMM yyyy",
      )
    : placeholder;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="lg"
          aria-label={`${label}: ${text}`}
          data-empty={!date}
          className="data-[empty=true]:text-muted-foreground border-input w-full min-w-0 justify-start font-normal"
        >
          <CalendarDays data-icon="inline-start" />
          <span className="truncate">{text}</span>
        </Button>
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
          disabled={[
            ...(from ? [{ before: parseDate(from) ?? new Date() }] : []),
            ...(to ? [{ after: parseDate(to) ?? new Date() }] : []),
          ]}
          onSelect={(next) => {
            setOpen(false);
            // A second click on the same day clears it; keep it when a day is needed.
            if (next || !from) onChange(serialiseDate(next));
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

const HOURS = Array.from({ length: 12 }, (_, index) => index + 1);
const HALVES = ["AM", "PM"] as const;
type Half = (typeof HALVES)[number];

const TIME_BUTTON =
  "h-10 w-full min-w-0 rounded-lg px-0 text-sm font-normal tabular-nums data-[state=on]:bg-gd-green data-[state=on]:font-semibold data-[state=on]:text-white md:h-8";

export function TimePicker({
  label,
  value,
  onChange,
  empty,
  step = 15,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  // The words for no time. Without it a time is always picked.
  empty?: string;
  // Minutes between the choices.
  step?: 5 | 15;
}) {
  const [open, setOpen] = useState(false);
  const shown = value || !empty ? clockLabel(value) : empty;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="lg"
          aria-label={`${label}: ${shown}`}
          className="border-input w-full min-w-0 justify-start font-normal tabular-nums"
        >
          <Clock data-icon="inline-start" />
          <span className="truncate">{shown}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={12} className="w-64 p-3">
        <TimeButtons value={value} onChange={onChange} step={step} />
        <div className="mt-3 flex justify-end gap-2">
          {empty && value ? (
            <Button
              type="button"
              variant="ghost"
              size="lg"
              className="text-muted-foreground mr-auto"
              onClick={() => {
                onChange("");
                setOpen(false);
              }}
            >
              {empty}
            </Button>
          ) : null}
          <Button type="button" size="lg" onClick={() => setOpen(false)}>
            Done
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

// AM or PM, the hour, the minutes. Every tap counts at once.
function TimeButtons({
  value,
  onChange,
  step,
}: {
  value: string;
  onChange: (value: string) => void;
  step: number;
}) {
  const [hours, minute] = value ? value.split(":").map(Number) : [null, null];
  const [half, setHalf] = useState<Half>(
    hours !== null && hours >= 12 ? "PM" : "AM",
  );
  const hour = hours === null ? null : hours % 12 || 12;
  const minutes = Array.from({ length: 60 / step }, (_, index) => index * step);
  // A time from before that is not one of the choices stays there.
  if (minute !== null && !minutes.includes(minute))
    minutes.splice(Math.ceil(minute / step), 0, minute);

  const set = (nextHour: number, nextMinute: number, nextHalf: Half) =>
    onChange(
      clockAt(
        ((nextHour % 12) + (nextHalf === "PM" ? 12 : 0)) * 60 + nextMinute,
      ),
    );

  return (
    <div className="grid gap-3">
      <TimeGroup
        label="AM or PM"
        hidden
        className="bg-muted grid-cols-2 rounded-lg p-0.5"
        value={half}
        options={HALVES.map((item) => ({ value: item, label: item }))}
        onPick={(next) => {
          setHalf(next as Half);
          if (hour !== null) set(hour, minute ?? 0, next as Half);
        }}
      />
      <TimeGroup
        label="Hour"
        className="grid-cols-6"
        value={String(hour ?? "")}
        options={HOURS.map((item) => ({
          value: String(item),
          label: String(item),
        }))}
        onPick={(next) => set(Number(next), minute ?? 0, half)}
      />
      <TimeGroup
        label="Minutes"
        className={step === 15 ? "grid-cols-4" : "grid-cols-6"}
        value={String(minute ?? "")}
        options={minutes.map((item) => ({
          value: String(item),
          label: String(item).padStart(2, "0"),
        }))}
        onPick={(next) => set(hour ?? 9, Number(next), half)}
      />
    </div>
  );
}

function TimeGroup({
  label,
  hidden = false,
  className,
  value,
  options,
  onPick,
}: {
  label: string;
  hidden?: boolean;
  className: string;
  value: string;
  options: Option[];
  onPick: (value: string) => void;
}) {
  return (
    <div className="grid gap-1">
      {hidden ? null : (
        <span aria-hidden className="text-muted-foreground text-xs">
          {label}
        </span>
      )}
      <ToggleGroup
        type="single"
        aria-label={label}
        value={value}
        onValueChange={(next) => next && onPick(next)}
        className={cn("grid w-full gap-1", className)}
      >
        {options.map((option) => (
          <ToggleGroupItem
            key={option.value}
            value={option.value}
            className={cn(TIME_BUTTON, !hidden && "bg-black/[0.04]")}
          >
            {option.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

// Small buttons to pick one, or many, of a few words.
export function Pills({
  label,
  options,
  optional,
  ...pick
}: {
  label: string;
  options: Option[];
  // Pressing the chosen one again clears it.
  optional?: boolean;
} & (
  | { many?: false; value: string; onChange: (value: string) => void }
  | { many: true; value: string[]; onChange: (value: string[]) => void }
)) {
  const look = { "aria-label": label, className: "w-full flex-wrap gap-1.5" };
  const items = options.map((option) => (
    <ToggleGroupItem
      key={option.value}
      value={option.value}
      variant="outline"
      className="data-[state=on]:bg-good-soft data-[state=on]:text-gd-green-ink h-9 px-3 font-normal data-[state=on]:border-transparent data-[state=on]:font-medium md:h-8"
    >
      {option.label}
    </ToggleGroupItem>
  ));
  return pick.many ? (
    <ToggleGroup
      type="multiple"
      value={pick.value}
      onValueChange={pick.onChange}
      {...look}
    >
      {items}
    </ToggleGroup>
  ) : (
    <ToggleGroup
      type="single"
      value={pick.value}
      onValueChange={(next) => (next || optional ? pick.onChange(next) : null)}
      {...look}
    >
      {items}
    </ToggleGroup>
  );
}

function findOpener() {
  const at = document.activeElement;
  const layer = at?.closest('[role="menu"], [data-slot="popover-content"]');
  return layer?.id
    ? document.querySelector<HTMLElement>(
        `[aria-controls="${CSS.escape(layer.id)}"]`,
      )
    : at instanceof HTMLElement
      ? at
      : null;
}

function useFocusBack(open: boolean) {
  const [was, setWas] = useState(false);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  if (open !== was) {
    setWas(open);
    if (open) setOpener(findOpener());
  }
  return (event: Event) => {
    if (!opener?.isConnected) return;
    event.preventDefault();
    opener.focus();
  };
}

export function FormDialog({
  open,
  onClose,
  title,
  note,
  wide,
  land,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  note?: React.ReactNode;
  wide?: boolean;
  // Landscape, for a long form. A click outside does not close it.
  land?: boolean;
  children: React.ReactNode;
}) {
  const focusBack = useFocusBack(open);
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent
        onCloseAutoFocus={focusBack}
        onInteractOutside={land ? (event) => event.preventDefault() : undefined}
        aria-describedby={undefined}
        className={cn(
          "max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] gap-5 overflow-y-auto rounded-2xl p-5 sm:p-6",
          "**:data-[slot=dialog-footer]:m-0 **:data-[slot=dialog-footer]:rounded-none **:data-[slot=dialog-footer]:border-0 **:data-[slot=dialog-footer]:bg-transparent **:data-[slot=dialog-footer]:p-0 **:data-[slot=dialog-footer]:pt-1",
          land ? "sm:max-w-5xl" : wide ? "sm:max-w-3xl" : "sm:max-w-lg",
        )}
      >
        <DialogHeader className="pr-8">
          <DialogTitle className="text-lg leading-snug font-semibold tracking-[-0.015em]">
            {title}
          </DialogTitle>
          {note ? (
            <p className="text-muted-foreground text-[13px] leading-5 tabular-nums">
              {note}
            </p>
          ) : null}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  question,
  note,
  confirm,
  cancel = "Cancel",
  pending,
  problem,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  question: string;
  note?: string;
  confirm: string;
  cancel?: string;
  pending?: boolean;
  problem?: string;
  onConfirm: () => void;
}) {
  const focusBack = useFocusBack(open);
  return (
    <AlertDialog open={open} onOpenChange={(next) => (next ? null : onClose())}>
      <AlertDialogContent
        onCloseAutoFocus={focusBack}
        className="rounded-2xl **:data-[slot=alert-dialog-footer]:border-0 **:data-[slot=alert-dialog-footer]:bg-transparent **:data-[slot=alert-dialog-footer]:pt-0"
        size="sm"
        {...(note ? null : { "aria-describedby": undefined })}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{question}</AlertDialogTitle>
          {note ? (
            <AlertDialogDescription>{note}</AlertDialogDescription>
          ) : null}
        </AlertDialogHeader>
        {problem ? <Problem>{problem}</Problem> : null}
        <AlertDialogFooter>
          <AlertDialogCancel size="lg">{cancel}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            size="lg"
            disabled={pending}
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
          >
            {pending ? <Spinner data-icon="inline-start" /> : null}
            {confirm}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function ConfirmButton({
  question,
  note,
  confirm,
  pending,
  onConfirm,
  children,
  ...button
}: {
  question: string;
  note?: string;
  confirm: string;
  pending?: boolean;
  onConfirm: () => void;
} & Omit<React.ComponentProps<typeof Button>, "onClick" | "type">) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button
        type="button"
        disabled={pending}
        {...button}
        className={cn(
          pending && "[&>svg:not([role=status])]:hidden",
          button.className,
        )}
        onClick={() => setAsking(true)}
      >
        {pending ? <Spinner data-icon="inline-start" /> : null}
        {children}
      </Button>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        question={question}
        note={note}
        confirm={confirm}
        onConfirm={() => {
          setAsking(false);
          onConfirm();
        }}
      />
    </>
  );
}
