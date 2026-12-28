"use client";

import { useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";

import {
  addPlanCard,
  deletePlanCard,
  movePlanCard,
  renamePlanCard,
} from "@/app/(admin)/planning/actions";
import { useCanChange } from "@/components/admin/can-change";
import { HoverLink } from "@/components/admin/link-wait";
import { PageHeading } from "@/components/admin/page-heading";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/sonner";
import { Textarea } from "@/components/ui/textarea";
import {
  inOrder,
  PLAN_TITLE_MAX,
  positionAt,
  shiftWeek,
  weekDays,
  weekNumber,
  type PlanCard,
} from "@/lib/company/plan";
import { useSavedList } from "@/lib/hooks/use-saved-list";
import { useQuery } from "@/lib/hooks/use-search-scope";
import { cn } from "@/lib/utils";
import { weekKey } from "@/lib/work/tasks";

type Place = { week: string | null; index: number };

const columnName = (week: string | null) =>
  week ? `Week ${weekNumber(week)}` : "Ideas";

export function PlanBoard({
  cards: saved,
  weeks,
  thisWeek,
}: {
  cards: PlanCard[];
  weeks: string[];
  thisWeek: string;
}) {
  const canChange = useCanChange();
  const words = useQuery().trim().toLowerCase();
  const { items, change } = useSavedList(saved);
  const [dragged, setDragged] = useState<PlanCard | null>(null);
  const [over, setOver] = useState<Place | null>(null);
  const columns = [null, ...weeks];
  const cardsIn = (week: string | null) =>
    inOrder(items.filter((card) => card.week === week));

  function add(week: string | null, title: string) {
    const card = {
      id: crypto.randomUUID(),
      title,
      week,
      position: positionAt(cardsIn(week), cardsIn(week).length),
    };
    void change(
      (list) => [...list, card],
      () => addPlanCard(card),
    );
  }

  function move(card: PlanCard, { week, index }: Place) {
    const others = cardsIn(week).filter((item) => item.id !== card.id);
    const next = { ...card, week, position: positionAt(others, index) };
    void change(
      (list) => list.map((item) => (item.id === card.id ? next : item)),
      () => movePlanCard({ id: card.id, week, position: next.position }),
    );
  }

  function rename(card: PlanCard, title: string) {
    if (title === card.title) return;
    void change(
      (list) =>
        list.map((item) => (item.id === card.id ? { ...item, title } : item)),
      () => renamePlanCard(card.id, title),
    );
  }

  async function remove(card: PlanCard) {
    const gone = await change(
      (list) => list.filter((item) => item.id !== card.id),
      () => deletePlanCard(card.id),
    );
    if (!gone) return;
    toast("Card deleted", {
      action: {
        label: "Undo",
        onClick: () =>
          void change(
            (list) => [...list, card],
            () => addPlanCard(card),
          ),
      },
    });
  }

  // The place among the other cards, from where the pointer is.
  function placeAt(event: React.DragEvent<HTMLElement>, week: string | null) {
    const rows = [
      ...event.currentTarget.querySelectorAll<HTMLElement>("[data-card]"),
    ].filter((row) => row.dataset.card !== dragged?.id);
    const index = rows.findIndex((row) => {
      const box = row.getBoundingClientRect();
      return event.clientY < box.top + box.height / 2;
    });
    return { week, index: index < 0 ? rows.length : index };
  }

  const link = (first: string) => `/planning?week=${weekKey(first)}`;

  return (
    <>
      <PageHeading
        title="Planning"
        action={
          <div className="flex items-center gap-1 max-sm:justify-between">
            <Button
              asChild
              variant="outline"
              size="icon"
              className="size-10 md:size-8"
            >
              <HoverLink
                href={link(shiftWeek(weeks[0], -1))}
                mark={false}
                aria-label="Week before"
              >
                <ChevronLeft />
              </HoverLink>
            </Button>
            <Button
              asChild
              variant="outline"
              className={cn(
                "h-10 md:h-8",
                weeks[0] === thisWeek && "pointer-events-none opacity-50",
              )}
            >
              <HoverLink
                href="/planning"
                mark={false}
                aria-disabled={weeks[0] === thisWeek}
              >
                This week
              </HoverLink>
            </Button>
            <Button
              asChild
              variant="outline"
              size="icon"
              className="size-10 md:size-8"
            >
              <HoverLink
                href={link(shiftWeek(weeks[0], 1))}
                mark={false}
                aria-label="Week after"
              >
                <ChevronRight />
              </HoverLink>
            </Button>
          </div>
        }
      />
      <div className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-3 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:scroll-px-0 lg:px-0">
        {columns.map((week) => {
          const cards = cardsIn(week);
          const shown = words
            ? cards.filter((card) => card.title.toLowerCase().includes(words))
            : cards;
          const others = cards.filter((card) => card.id !== dragged?.id);
          const target = dragged && over?.week === week ? over.index : null;
          return (
            <section
              key={week ?? "ideas"}
              aria-label={columnName(week)}
              onDragOver={(event) => {
                if (!dragged) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                const place = placeAt(event, week);
                if (over?.week !== week || over.index !== place.index)
                  setOver(place);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node))
                  setOver((now) => (now?.week === week ? null : now));
              }}
              onDrop={(event) => {
                if (!dragged) return;
                event.preventDefault();
                move(dragged, placeAt(event, week));
                setDragged(null);
                setOver(null);
              }}
              className={cn(
                "flex h-[calc(100dvh-11rem-var(--notice))] min-h-80 w-[78vw] max-w-72 shrink-0 snap-start flex-col rounded-2xl transition-colors duration-150 sm:w-60 lg:w-auto lg:max-w-none lg:min-w-52 lg:flex-1",
                target === null ? "bg-muted" : "bg-good-soft",
                // On a phone this week comes first.
                week === null && "max-lg:order-last",
              )}
            >
              <header className="px-4 pt-3.5 pb-2.5">
                <h2 className="flex items-center gap-2 text-sm font-semibold tracking-[-0.01em]">
                  {week ? null : (
                    <Lightbulb className="text-muted-foreground size-4" />
                  )}
                  {columnName(week)}
                  {week === thisWeek ? (
                    <span className="bg-gd-green/14 text-gd-green-ink rounded-full px-2 py-0.5 text-[11px] font-medium">
                      Now
                    </span>
                  ) : null}
                  <span className="text-muted-foreground ml-auto text-[13px] font-normal tabular-nums">
                    {cards.length || null}
                  </span>
                </h2>
                <p className="text-muted-foreground mt-0.5 text-xs">
                  {week ? weekDays(week) : "For some week later"}
                </p>
              </header>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
                <ul>
                  {shown.map((card) => {
                    const index = others.indexOf(card);
                    return (
                      <Card
                        key={card.id}
                        card={card}
                        lifted={dragged?.id === card.id}
                        marked={target !== null && target === index}
                        columns={columns.filter((to) => to !== week)}
                        onLift={setDragged}
                        onDropped={() => {
                          setDragged(null);
                          setOver(null);
                        }}
                        onMove={(to) =>
                          move(card, { week: to, index: cardsIn(to).length })
                        }
                        onRename={(title) => rename(card, title)}
                        onDelete={() => void remove(card)}
                      />
                    );
                  })}
                </ul>
                <div
                  aria-hidden
                  className={cn(
                    "mx-1 h-0.5 rounded-full",
                    target === others.length && "bg-gd-green",
                  )}
                />
                {canChange ? (
                  <AddCard
                    label={`Add to ${columnName(week)}`}
                    onAdd={(title) => add(week, title)}
                  />
                ) : null}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

function Card({
  card,
  lifted,
  marked,
  columns,
  onLift,
  onDropped,
  onMove,
  onRename,
  onDelete,
}: {
  card: PlanCard;
  lifted: boolean;
  marked: boolean;
  columns: (string | null)[];
  onLift: (card: PlanCard) => void;
  onDropped: () => void;
  onMove: (week: string | null) => void;
  onRename: (title: string) => void;
  onDelete: () => void;
}) {
  const canChange = useCanChange();
  const [editing, setEditing] = useState(false);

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
          "flex items-start gap-1 rounded-xl border border-black/[0.07] bg-white p-3 shadow-xs transition-shadow duration-150 hover:shadow-md",
          canChange && "cursor-grab active:cursor-grabbing",
          lifted && "opacity-45",
        )}
      >
        <p
          className="min-w-0 flex-1 text-sm leading-5 [overflow-wrap:anywhere] whitespace-pre-wrap"
          onDoubleClick={() => canChange && setEditing(true)}
        >
          {card.title}
        </p>
        {canChange ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label={`Options for ${card.title.slice(0, 60)}`}
                className="text-muted-foreground -mt-1 -mr-1 max-md:size-9"
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-44">
              <DropdownMenuItem onSelect={() => setEditing(true)}>
                <Pencil />
                Edit
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {columns.map((week) => (
                <DropdownMenuItem
                  key={week ?? "ideas"}
                  onSelect={() => onMove(week)}
                >
                  Move to {columnName(week)}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                <Trash2 />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    </li>
  );
}

function AddCard({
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
