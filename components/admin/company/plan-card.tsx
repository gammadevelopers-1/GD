"use client";

import { useRef, useState } from "react";
import { MoreHorizontal, Pencil, Plus, Trash2, Undo2 } from "lucide-react";

import { useCanChange } from "@/components/admin/can-change";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { FOCUS_RING } from "@/lib/admin-ui";
import {
  PLAN_TITLE_MAX,
  placeName,
  type PlanCard,
  type PlanPriority,
  type PlanSpan,
} from "@/lib/company/plan";
import { cn } from "@/lib/utils";

const COLOURS = [
  {
    key: "yellow",
    label: "Yellow",
    fill: "bg-amber-400 dark:bg-yellow-600",
    ring: "border-amber-400 dark:border-yellow-600",
  },
  {
    key: "red",
    label: "Red",
    fill: "bg-red-600 dark:bg-red-500",
    ring: "border-red-600 dark:border-red-500",
  },
] as const;

export function Card({
  card,
  span,
  lifted,
  marked = false,
  places,
  onLift,
  onDropped,
  onMove,
  onRename,
  onColour,
  onRemove,
  back,
}: {
  card: PlanCard;
  span: PlanSpan;
  lifted: boolean;
  marked?: boolean;
  // Where the menu can move it to.
  places: (string | null)[];
  onLift: (card: PlanCard) => void;
  onDropped: () => void;
  onMove: (week: string | null) => void;
  onRename: (title: string) => void;
  onColour: (priority: PlanPriority) => void;
  // Not there for a card of the week next to the days.
  onRemove?: () => void;
  // For a card that came from the week.
  back?: { label: string; go: () => void };
}) {
  const canChange = useCanChange();
  const [editing, setEditing] = useState(false);
  const { priority } = card;
  const colour = COLOURS.find((item) => item.key === priority);

  if (editing)
    return (
      <li className="pb-2">
        <Writer
          label="Edit card"
          start={card.title}
          onSave={(title) => {
            setEditing(false);
            onRename(title);
          }}
          onCancel={() => setEditing(false)}
        />
      </li>
    );

  return (
    <li
      data-card={card.id}
      draggable={canChange}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", card.title);
        onLift(card);
      }}
      onDragEnd={onDropped}
      className="relative pb-2"
    >
      {marked ? (
        <span
          aria-hidden
          className="bg-gd-green absolute inset-x-1 -top-1.5 h-0.5 rounded-full"
        />
      ) : null}
      <div
        className={cn(
          "relative overflow-hidden rounded-xl border border-black/[0.07] bg-white py-2.5 pr-2 pl-3.5 shadow-xs transition-shadow duration-150 hover:shadow-md",
          canChange && "cursor-grab active:cursor-grabbing",
          lifted && "opacity-45",
        )}
      >
        {colour ? (
          <span
            aria-hidden
            className={cn("absolute inset-y-0 left-0 w-1", colour.fill)}
          />
        ) : null}
        <p
          className="pr-1.5 text-sm leading-5 [overflow-wrap:anywhere] whitespace-pre-wrap"
          onDoubleClick={() => canChange && setEditing(true)}
        >
          {card.title}
        </p>
        {!canChange && colour ? (
          <span className="sr-only">Priority: {colour.label}</span>
        ) : null}
        {canChange ? (
          <div className="mt-1.5 flex items-center justify-between">
            <div role="group" aria-label="Priority" className="-ml-1.5 flex">
              {COLOURS.map((item) => {
                const on = item.key === priority;
                return (
                  <button
                    key={item.key}
                    type="button"
                    title="Priority"
                    aria-label={item.label}
                    aria-pressed={on}
                    onClick={() => onColour(on ? "" : item.key)}
                    className={cn(
                      "grid size-6 place-items-center rounded-lg transition-colors duration-150 hover:bg-black/[0.05] max-md:size-9",
                      FOCUS_RING,
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "size-3 rounded-full border-2",
                        item.ring,
                        on && item.fill,
                      )}
                    />
                  </button>
                );
              })}
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label={`Options for ${card.title.slice(0, 60)}`}
                  className="text-muted-foreground max-md:size-9"
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-52">
                <DropdownMenuItem onSelect={() => setEditing(true)}>
                  <Pencil />
                  Edit
                </DropdownMenuItem>
                {back ? (
                  <DropdownMenuItem onSelect={back.go}>
                    <Undo2 />
                    {back.label}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                {places.map((week) => (
                  <DropdownMenuItem
                    key={week ?? "ideas"}
                    onSelect={() => onMove(week)}
                  >
                    Move to {placeName(span, week)}
                  </DropdownMenuItem>
                ))}
                {onRemove ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={onRemove}>
                      <Trash2 />
                      Delete
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
      </div>
    </li>
  );
}

export function AddCard({
  label,
  onAdd,
}: {
  label: string;
  onAdd: (title: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  if (!open)
    return (
      <Button
        type="button"
        variant="ghost"
        aria-label={label}
        className="text-muted-foreground mt-1 h-10 w-full justify-start md:h-8"
        onClick={() => setOpen(true)}
      >
        <Plus />
        Add
      </Button>
    );
  return (
    <div className="mt-1.5">
      <Writer
        key={round}
        label={label}
        start=""
        onSave={(title, more) => {
          onAdd(title);
          if (more) setRound(round + 1);
          else setOpen(false);
        }}
        onCancel={() => setOpen(false)}
      />
    </div>
  );
}

// Enter saves, Shift and Enter makes a new line, Escape closes.
function Writer({
  label,
  start,
  onSave,
  onCancel,
}: {
  label: string;
  start: string;
  // more: Enter was pressed, so another one may follow.
  onSave: (title: string, more: boolean) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(start);
  const done = useRef(false);
  const clean = text.trim();

  function finish(save: boolean, more = false) {
    if (done.current) return;
    done.current = true;
    if (save && clean) onSave(clean, more);
    else onCancel();
  }

  return (
    <Textarea
      autoFocus
      aria-label={label}
      value={text}
      maxLength={PLAN_TITLE_MAX}
      rows={2}
      placeholder="What is the plan?"
      onFocus={(event) => {
        const end = event.target.value.length;
        event.target.setSelectionRange(end, end);
      }}
      onChange={(event) => setText(event.target.value)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          finish(true, true);
        }
        if (event.key === "Escape") {
          event.stopPropagation();
          finish(false);
        }
      }}
      // Switching to another app keeps the box open.
      onBlur={() => {
        if (document.hasFocus()) finish(true);
      }}
      className="min-h-15 rounded-xl bg-white dark:bg-white"
    />
  );
}
