"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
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
  namePlan,
  renamePlanCard,
  setPlanPriority,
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
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { FOCUS_RING } from "@/lib/admin-ui";
import {
  boardHref,
  columnDays,
  columnName,
  inOrder,
  PLAN_NAME_MAX,
  PLAN_PRIORITIES,
  PLAN_SPAN_LABEL,
  PLAN_SPANS,
  PLAN_TITLE_MAX,
  positionAt,
  shift,
  type PlanCard,
  type PlanName,
  type PlanPriority,
  type PlanSpan,
} from "@/lib/company/plan";
import { useSavedList } from "@/lib/hooks/use-saved-list";
import { useQuery } from "@/lib/hooks/use-search-scope";
import { cn } from "@/lib/utils";

type Place = { week: string | null; index: number };

const PRIORITY_DOT: Record<PlanPriority, string> = {
  "": "border-foreground/25 border-[1.5px]",
  yellow: "bg-amber-400",
  red: "bg-red-600",
};
const PRIORITY_WORD: Record<PlanPriority, string> = {
  "": "none",
  yellow: "yellow",
  red: "red",
};

const NOW: Record<PlanSpan, string> = {
  quarter: "This year",
  week: "This week",
  day: "Today",
};
const STEP: Record<PlanSpan, string> = {
  quarter: "Year",
  week: "Week",
  day: "Day",
};

const COLUMN =
  "flex h-[calc(100dvh-14rem-var(--notice))] min-h-80 w-[78vw] max-w-72 shrink-0 snap-start flex-col rounded-2xl transition-colors duration-150 sm:w-60 lg:w-auto lg:max-w-none lg:min-w-48 lg:flex-1";

export function PlanBoard({
  span,
  now,
  columns: starts,
  cards: saved,
  names: savedNames,
  sprint,
  sprintCards,
}: {
  span: PlanSpan;
  now: string;
  columns: string[];
  cards: PlanCard[];
  names: PlanName[];
  // With the days: the Monday of the week they are in, and its cards.
  sprint: string | null;
  sprintCards: PlanCard[];
}) {
  const canChange = useCanChange();
  const router = useRouter();
  const words = useQuery().trim().toLowerCase();
  const { items, change } = useSavedList(saved);
  const names = useSavedList(savedNames);
  const [dragged, setDragged] = useState<PlanCard | null>(null);
  const [over, setOver] = useState<Place | null>(null);
  const [view, setView] = useState<PlanSpan>(span);
  const [, startTransition] = useTransition();
  // A day has its week next to it instead of the ideas.
  const columns = sprint ? starts : [null, ...starts];
  const cardsIn = (week: string | null) =>
    inOrder(items.filter((card) => card.week === week));
  const nameOf = (start: string | null) =>
    names.items.find((item) => item.starts === start)?.name ?? "";
  const matches = (card: PlanCard) =>
    !words || card.title.toLowerCase().includes(words);

  function add(place: Place, title: string, priority: PlanPriority = "") {
    const card: PlanCard = {
      id: crypto.randomUUID(),
      title,
      span,
      week: place.week,
      position: positionAt(cardsIn(place.week), place.index),
      priority,
    };
    void change(
      (list) => [...list, card],
      () => addPlanCard(card),
    );
  }

  const addLast = (week: string | null, title: string, from?: PlanCard) =>
    add({ week, index: cardsIn(week).length }, title, from?.priority);

  function move(card: PlanCard, { week, index }: Place) {
    const others = cardsIn(week).filter((item) => item.id !== card.id);
    const next = { ...card, week, position: positionAt(others, index) };
    void change(
      (list) => list.map((item) => (item.id === card.id ? next : item)),
      () => movePlanCard({ id: card.id, span, week, position: next.position }),
    );
  }

  // A card of the week stays in the week, the day gets its own copy.
  const drop = (card: PlanCard, place: Place) =>
    card.span === span
      ? move(card, place)
      : add(place, card.title, card.priority);

  function edit(
    card: PlanCard,
    part: Partial<PlanCard>,
    save: () => ReturnType<typeof renamePlanCard>,
  ) {
    void change(
      (list) =>
        list.map((item) => (item.id === card.id ? { ...item, ...part } : item)),
      save,
    );
  }

  function nameColumn(start: string, name: string) {
    if (name === nameOf(start)) return;
    void names.change(
      (list) => [
        ...list.filter((item) => item.starts !== start),
        ...(name ? [{ starts: start, name }] : []),
      ],
      () => namePlan(span, start, name),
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

  const settle = () => {
    setDragged(null);
    setOver(null);
  };
  const step = span === "quarter" ? 4 : 1;
  const onNow =
    starts.includes(now) && (span === "quarter" || starts[0] === now);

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
                href={boardHref(span, shift(span, starts[0], -step))}
                mark={false}
                aria-label={`${STEP[span]} before`}
              >
                <ChevronLeft />
              </HoverLink>
            </Button>
            <Button
              asChild
              variant="outline"
              className={cn(
                "h-10 md:h-8",
                onNow && "pointer-events-none opacity-50",
              )}
            >
              <HoverLink
                href={boardHref(span)}
                mark={false}
                aria-disabled={onNow}
              >
                {span === "quarter" && !onNow ? NOW.quarter : null}
                {span === "quarter" && onNow ? starts[0].slice(0, 4) : null}
                {span !== "quarter" ? NOW[span] : null}
              </HoverLink>
            </Button>
            <Button
              asChild
              variant="outline"
              size="icon"
              className="size-10 md:size-8"
            >
              <HoverLink
                href={boardHref(span, shift(span, starts[0], step))}
                mark={false}
                aria-label={`${STEP[span]} after`}
              >
                <ChevronRight />
              </HoverLink>
            </Button>
          </div>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Tabs
          value={view}
          onValueChange={(next) => {
            setView(next as PlanSpan);
            startTransition(() => router.push(boardHref(next as PlanSpan)));
          }}
        >
          <TabsList className="max-md:h-10!">
            {PLAN_SPANS.map((item) => (
              <TabsTrigger key={item} value={item} className="px-3">
                {PLAN_SPAN_LABEL[item]}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        {sprint ? (
          <p className="text-muted-foreground text-[13px]">
            Only you see your days
          </p>
        ) : null}
      </div>
      <div className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-3 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:scroll-px-0 lg:px-0">
        {sprint ? (
          <section
            aria-label={columnName("week", sprint)}
            className={cn(
              COLUMN,
              "border border-black/[0.07] max-lg:order-last",
            )}
          >
            <header className="px-4 pt-3.5 pb-2.5">
              <h2 className="truncate text-sm font-semibold tracking-[-0.01em]">
                {nameOf(sprint) || columnName("week", sprint)}
              </h2>
              <p className="text-muted-foreground mt-0.5 text-xs">
                {canChange
                  ? "Drag a card to a day"
                  : columnDays("week", sprint)}
              </p>
            </header>
            <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
              {inOrder(sprintCards)
                .filter(matches)
                .map((card) => (
                  <Card
                    key={card.id}
                    card={card}
                    span={span}
                    lifted={dragged?.id === card.id}
                    columns={starts}
                    onLift={setDragged}
                    onDropped={settle}
                    onMove={(to) => addLast(to, card.title, card)}
                  />
                ))}
              {sprintCards.length ? null : (
                <li className="text-muted-foreground px-2 py-1 text-[13px]">
                  Nothing planned for this week
                </li>
              )}
            </ul>
          </section>
        ) : null}
        {columns.map((week) => {
          const cards = cardsIn(week);
          const others = cards.filter((card) => card.id !== dragged?.id);
          const target = dragged && over?.week === week ? over.index : null;
          const plain = columnName(span, week);
          return (
            <section
              key={week ?? "ideas"}
              aria-label={plain}
              onDragOver={(event) => {
                if (!dragged) return;
                event.preventDefault();
                event.dataTransfer.dropEffect =
                  dragged.span === span ? "move" : "copy";
                const place = placeAt(event, week);
                if (over?.week !== week || over.index !== place.index)
                  setOver(place);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node))
                  setOver((place) => (place?.week === week ? null : place));
              }}
              onDrop={(event) => {
                if (!dragged) return;
                event.preventDefault();
                drop(dragged, placeAt(event, week));
                settle();
              }}
              className={cn(
                COLUMN,
                target === null ? "bg-muted" : "bg-good-soft",
                // On a phone the first column with a date comes first.
                week === null && "max-lg:order-last",
              )}
            >
              <header className="px-4 pt-3.5 pb-2.5">
                <div className="flex items-center gap-2">
                  {week ? null : (
                    <Lightbulb className="text-muted-foreground size-4 shrink-0" />
                  )}
                  <ColumnTitle
                    key={nameOf(week)}
                    plain={plain}
                    name={span === "day" ? "" : nameOf(week)}
                    onName={
                      canChange && week && span !== "day"
                        ? (name) => nameColumn(week, name)
                        : undefined
                    }
                  />
                  {week === now ? (
                    <span className="bg-gd-green/14 text-gd-green-ink shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium">
                      Now
                    </span>
                  ) : null}
                  <span className="text-muted-foreground ml-auto text-[13px] tabular-nums">
                    {cards.length || null}
                  </span>
                </div>
                <p className="text-muted-foreground mt-0.5 truncate text-xs">
                  {week
                    ? `${nameOf(week) && span !== "day" ? `${plain}, ` : ""}${columnDays(span, week)}`
                    : `For some ${span} later`}
                </p>
              </header>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
                <ul>
                  {cards.filter(matches).map((card) => {
                    const index = others.indexOf(card);
                    return (
                      <Card
                        key={card.id}
                        card={card}
                        span={span}
                        lifted={dragged?.id === card.id}
                        marked={target !== null && target === index}
                        columns={columns.filter((to) => to !== week)}
                        onLift={setDragged}
                        onDropped={settle}
                        onMove={(to) =>
                          move(card, { week: to, index: cardsIn(to).length })
                        }
                        own={{
                          rename: (title) =>
                            title === card.title
                              ? undefined
                              : edit(card, { title }, () =>
                                  renamePlanCard(card.id, title),
                                ),
                          colour: (priority) =>
                            edit(card, { priority }, () =>
                              setPlanPriority(card.id, priority),
                            ),
                          remove: () => void remove(card),
                        }}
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
                    label={`Add to ${plain}`}
                    onAdd={(title) => addLast(week, title)}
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

// Click the title to give the quarter or week a name. Empty takes it off.
function ColumnTitle({
  plain,
  name,
  onName,
}: {
  plain: string;
  name: string;
  onName?: (name: string) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const heading =
    "line-clamp-2 text-sm font-semibold tracking-[-0.01em] [overflow-wrap:anywhere]";
  if (!onName)
    return <h2 className={cn("min-w-0", heading)}>{name || plain}</h2>;

  const finish = (save: boolean) => {
    if (save && text !== null) onName(text.replace(/\s+/g, " ").trim());
    setText(null);
  };
  if (text !== null)
    return (
      <Input
        autoFocus
        aria-label={`Name of ${plain}`}
        placeholder={plain}
        maxLength={PLAN_NAME_MAX}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") finish(false);
        }}
        onBlur={() => finish(true)}
        className="-my-1.5 -ml-2 h-8 bg-white px-2"
      />
    );
  return (
    <h2 className="min-w-0">
      <button
        type="button"
        title="Click to name it"
        onClick={() => setText(name)}
        className={cn(
          "group flex max-w-full items-center gap-1.5 rounded text-left",
          FOCUS_RING,
        )}
      >
        <span className={heading}>{name || plain}</span>
        <Pencil
          aria-hidden
          className="text-muted-foreground size-3 shrink-0 opacity-0 transition-opacity duration-150 group-hover:opacity-100 pointer-coarse:opacity-100"
        />
      </button>
    </h2>
  );
}

function Card({
  card,
  span,
  lifted,
  marked = false,
  columns,
  onLift,
  onDropped,
  onMove,
  own,
}: {
  card: PlanCard;
  span: PlanSpan;
  lifted: boolean;
  marked?: boolean;
  columns: (string | null)[];
  onLift: (card: PlanCard) => void;
  onDropped: () => void;
  onMove: (week: string | null) => void;
  // Not there for a card of the week next to the days.
  own?: {
    rename: (title: string) => void;
    colour: (priority: PlanPriority) => void;
    remove: () => void;
  };
}) {
  const canChange = useCanChange();
  const [editing, setEditing] = useState(false);
  const { priority } = card;

  if (editing && own)
    return (
      <li className="pb-2">
        <Writer
          label="Edit card"
          start={card.title}
          onSave={(title) => {
            setEditing(false);
            own.rename(title);
          }}
          onCancel={() => setEditing(false)}
        />
      </li>
    );

  const dot = (
    <span
      aria-hidden
      className={cn("block size-2.5 rounded-full", PRIORITY_DOT[priority])}
    />
  );
  const next =
    PLAN_PRIORITIES[
      (PLAN_PRIORITIES.indexOf(priority) + 1) % PLAN_PRIORITIES.length
    ];

  return (
    <li
      data-card={card.id}
      draggable={canChange}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = own ? "move" : "copy";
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
          "flex items-start gap-1 rounded-xl border border-black/[0.07] bg-white p-3 pl-1.5 shadow-xs transition-shadow duration-150 hover:shadow-md",
          canChange && "cursor-grab active:cursor-grabbing",
          lifted && "opacity-45",
        )}
      >
        {canChange && own ? (
          <button
            type="button"
            title="Priority"
            aria-label={`Priority: ${PRIORITY_WORD[priority]}. Change to ${PRIORITY_WORD[next]}`}
            onClick={() => own.colour(next)}
            className={cn(
              "-my-1 grid size-7 shrink-0 place-items-center rounded-lg transition-colors duration-150 hover:bg-black/[0.05] max-md:-my-2 max-md:size-9",
              FOCUS_RING,
            )}
          >
            {dot}
          </button>
        ) : (
          <span className="-my-1 grid size-7 shrink-0 place-items-center">
            {priority ? (
              <>
                {dot}
                <span className="sr-only">
                  Priority: {PRIORITY_WORD[priority]}
                </span>
              </>
            ) : null}
          </span>
        )}
        <p
          className="min-w-0 flex-1 text-sm leading-5 [overflow-wrap:anywhere] whitespace-pre-wrap"
          onDoubleClick={() => canChange && own && setEditing(true)}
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
              {own ? (
                <>
                  <DropdownMenuItem onSelect={() => setEditing(true)}>
                    <Pencil />
                    Edit
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              ) : null}
              {columns.map((week) => (
                <DropdownMenuItem
                  key={week ?? "ideas"}
                  onSelect={() => onMove(week)}
                >
                  {own ? "Move" : "Add"} to {columnName(span, week)}
                </DropdownMenuItem>
              ))}
              {own ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={own.remove}>
                    <Trash2 />
                    Delete
                  </DropdownMenuItem>
                </>
              ) : null}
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
