"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Lightbulb, Pencil } from "lucide-react";

import {
  addPlanCard,
  deletePlanCard,
  movePlanCard,
  namePlan,
  renamePlanCard,
  setPlanPriority,
} from "@/app/(admin)/planning/actions";
import { useCanChange } from "@/components/admin/can-change";
import { AddCard, Card } from "@/components/admin/company/plan-card";
import { PageHeading } from "@/components/admin/page-heading";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FOCUS_RING } from "@/lib/admin-ui";
import {
  boardHref,
  columnDays,
  columnName,
  inOrder,
  PLAN_NAME_MAX,
  PLAN_SPAN_LABEL,
  PLAN_SPANS,
  positionAt,
  shift,
  startOf,
  type PlanCard,
  type PlanName,
  type PlanPriority,
  type PlanSpan,
} from "@/lib/company/plan";
import { useReducedMotion } from "@/lib/hooks/use-reduced-motion";
import { useSavedList } from "@/lib/hooks/use-saved-list";
import { useQuery } from "@/lib/hooks/use-search-scope";
import { cn } from "@/lib/utils";

type Place = { week: string | null; index: number };

const NOW: Record<PlanSpan, string> = {
  quarter: "This quarter",
  week: "This week",
  day: "Today",
};
// How many places the menu of a card offers.
const NEAR: Record<PlanSpan, number> = { quarter: 4, week: 6, day: 7 };
// The list of the week, as a place to drop on.
const WEEK_LIST = "week-list";

const BOX = "flex flex-col rounded-2xl transition-colors duration-150";
const TALL = "lg:h-[calc(100dvh-14rem-var(--notice))] lg:min-h-96";

// How close to the side a dragged card has to be, and how fast the board then moves.
const EDGE = 88;
const PULL = 10;

export function PlanBoard({
  span,
  now,
  first,
  columns,
  cards: saved,
  placed,
  names: savedNames,
}: {
  span: PlanSpan;
  now: string;
  // The column the board opens on.
  first: string;
  columns: string[];
  // With the days, the cards of their weeks are in here too.
  cards: PlanCard[];
  // Cards of the week that are on a day outside this board.
  placed: string[];
  names: PlanName[];
}) {
  const canChange = useCanChange();
  const router = useRouter();
  const calm = useReducedMotion();
  const words = useQuery().trim().toLowerCase();
  const { items, change } = useSavedList(saved);
  const names = useSavedList(savedNames);
  const [dragged, setDragged] = useState<PlanCard | null>(null);
  const [over, setOver] = useState<Place | null>(null);
  const [view, setView] = useState<PlanSpan>(span);
  const [sprint, setSprint] = useState(startOf("week", first));
  const [, startTransition] = useTransition();
  const strip = useRef<HTMLDivElement>(null);

  const cardsIn = (week: string | null) =>
    inOrder(items.filter((card) => card.span === span && card.week === week));
  const nameOf = (start: string | null) =>
    names.items.find((item) => item.starts === start)?.name ?? "";
  const matches = (card: PlanCard) =>
    !words || card.title.toLowerCase().includes(words);

  const base = Math.max(
    0,
    columns.indexOf(columns.includes(now) ? now : first),
  );
  const near = [null, ...columns.slice(base, base + NEAR[span])];

  const sprintCards = inOrder(
    items.filter((card) => card.span === "week" && card.week === sprint),
  );
  const onDays = new Set([...placed, ...items.map((card) => card.from)]);
  const sourceOf = (card: PlanCard) =>
    items.find((item) => item.id === card.from);

  const leftOf = (start: string) => {
    const box = strip.current;
    const column = box?.querySelector<HTMLElement>(`[data-start="${start}"]`);
    const top = box?.firstElementChild as HTMLElement | null;
    return column && top ? column.offsetLeft - top.offsetLeft : null;
  };

  useLayoutEffect(() => {
    const left = leftOf(first);
    if (strip.current && left !== null) strip.current.scrollLeft = left;
  }, [first]);

  const open = (start?: string) =>
    startTransition(() => router.push(boardHref(span, start)));

  function goTo(start: string) {
    const left = columns.includes(start) ? leftOf(start) : null;
    if (left === null) return open(start);
    strip.current?.scrollTo({ left, behavior: calm ? "auto" : "smooth" });
  }

  // One board further. At the end it loads the next ones.
  function turn(way: -1 | 1) {
    const box = strip.current;
    if (!box) return;
    const room =
      way < 0
        ? box.scrollLeft
        : box.scrollWidth - box.clientWidth - box.scrollLeft;
    if (room < 8)
      return open(
        way < 0 ? shift(span, columns[0], -3) : columns[columns.length - 1],
      );
    const column = box.firstElementChild?.clientWidth ?? 0;
    box.scrollBy({
      left: way * Math.max(column + 12, box.clientWidth - column),
      behavior: calm ? "auto" : "smooth",
    });
  }

  function showWeek(week: string) {
    if (!columns.includes(week)) return open(week);
    setSprint(week);
    goTo(week);
  }

  // Dragging to the side of the board moves it.
  useEffect(() => {
    if (!dragged) return;
    let pull = 0;
    let frame = 0;
    const feel = ({ clientX }: DragEvent) => {
      const box = strip.current?.getBoundingClientRect();
      if (!box) return;
      const right = clientX - (box.right - EDGE);
      const left = box.left + EDGE - clientX;
      if (right > 0) pull = Math.min(1, right / EDGE) * PULL;
      else if (left > 0 && left <= EDGE + 12) pull = -(left / EDGE) * PULL;
      else pull = 0;
    };
    const rest = (event: DragEvent) => {
      if (!event.relatedTarget) pull = 0;
    };
    const tick = () => {
      if (pull) strip.current?.scrollBy({ left: pull, behavior: "instant" });
      frame = requestAnimationFrame(tick);
    };
    document.addEventListener("dragover", feel);
    document.addEventListener("dragleave", rest);
    frame = requestAnimationFrame(tick);
    return () => {
      document.removeEventListener("dragover", feel);
      document.removeEventListener("dragleave", rest);
      cancelAnimationFrame(frame);
    };
  }, [dragged]);

  function add(place: Place, title: string, week?: PlanCard) {
    const card: PlanCard = {
      id: crypto.randomUUID(),
      title,
      span,
      week: place.week,
      position: positionAt(cardsIn(place.week), place.index),
      priority: week?.priority ?? "",
      from: week?.id ?? null,
    };
    void change(
      (list) => [...list, card],
      () => addPlanCard(card),
    );
  }

  // A card of the week stays on the Weeks board for the team, here it goes on the day.
  function put(card: PlanCard, { week, index }: Place) {
    if (card.span !== span) return add({ week, index }, card.title, card);
    const others = cardsIn(week).filter((item) => item.id !== card.id);
    const next = { ...card, week, position: positionAt(others, index) };
    void change(
      (list) => list.map((item) => (item.id === card.id ? next : item)),
      () => movePlanCard({ id: card.id, span, week, position: next.position }),
    );
  }

  const putLast = (card: PlanCard, week: string | null) =>
    put(card, { week, index: cardsIn(week).length });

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

  function rename(card: PlanCard, title: string) {
    if (title !== card.title)
      edit(card, { title }, () => renamePlanCard(card.id, title));
  }

  function colour(card: PlanCard, priority: PlanPriority) {
    if (priority !== card.priority)
      edit(card, { priority }, () => setPlanPriority(card.id, priority));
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

  const takeOff = (card: PlanCard) =>
    change(
      (list) => list.filter((item) => item.id !== card.id),
      () => deletePlanCard(card.id),
    );

  async function remove(card: PlanCard) {
    if (!(await takeOff(card))) return;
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

  // From a day back to the list of its week, with what was changed on the day.
  function giveBack(card: PlanCard) {
    const source = sourceOf(card);
    if (!source?.week) return;
    setSprint(source.week);
    void takeOff(card);
    rename(source, card.title);
    colour(source, card.priority);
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

  // What a box needs to have cards dropped on it.
  const dropOn = (week: string | null, onDrop: (place: Place) => void) => ({
    onDragOver: (event: React.DragEvent<HTMLElement>) => {
      if (!dragged) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      const place = placeAt(event, week);
      if (over?.week !== week || over.index !== place.index) setOver(place);
    },
    onDragLeave: (event: React.DragEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node))
        setOver((place) => (place?.week === week ? null : place));
    },
    onDrop: (event: React.DragEvent<HTMLElement>) => {
      if (!dragged) return;
      event.preventDefault();
      onDrop(placeAt(event, week));
      settle();
    },
  });

  const shared = (card: PlanCard) => ({
    card,
    span,
    lifted: dragged?.id === card.id,
    onLift: setDragged,
    onDropped: settle,
    onMove: (to: string | null) => putLast(card, to),
    onRename: (title: string) => rename(card, title),
    onColour: (priority: PlanPriority) => colour(card, priority),
  });

  function column(week: string | null, className: string) {
    const cards = cardsIn(week);
    const others = cards.filter((card) => card.id !== dragged?.id);
    const target = dragged && over?.week === week ? over.index : null;
    const plain = columnName(span, week);
    return (
      <section
        key={week ?? "ideas"}
        data-start={week ?? undefined}
        aria-label={plain}
        {...dropOn(week, (place) => dragged && put(dragged, place))}
        className={cn(
          BOX,
          target === null ? "bg-muted" : "bg-good-soft",
          className,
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
            {week === now ? <NowMark /> : null}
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
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-2 pb-2">
          <ul>
            {cards.filter(matches).map((card) => {
              const from = sourceOf(card)?.week;
              return (
                <Card
                  key={card.id}
                  {...shared(card)}
                  marked={target !== null && target === others.indexOf(card)}
                  places={near.filter((to) => to !== week)}
                  onRemove={() => void remove(card)}
                  back={
                    from
                      ? {
                          label: `Back to ${columnName("week", from)}`,
                          go: () => giveBack(card),
                        }
                      : undefined
                  }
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
              onAdd={(title) => add({ week, index: cards.length }, title)}
            />
          ) : null}
        </div>
      </section>
    );
  }

  const waiting = sprintCards.filter((card) => !onDays.has(card.id));
  const returns = Boolean(dragged && sourceOf(dragged)?.week);

  return (
    <>
      <PageHeading
        title="Planning"
        action={
          <div className="flex items-center gap-1 max-sm:justify-between">
            <Turn way={-1} onTurn={turn} className="lg:hidden" />
            <Button
              type="button"
              variant="outline"
              className="h-10 md:h-8"
              onClick={() => {
                setSprint(startOf("week", now));
                goTo(now);
              }}
            >
              {NOW[span]}
            </Button>
            <Turn way={1} onTurn={turn} className="lg:hidden" />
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
        {span === "day" ? (
          <p className="text-muted-foreground text-[13px]">
            Only you see your days and ideas
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-3 lg:flex-row">
        {/* On a phone the days come first. */}
        <div
          className={cn(
            "flex flex-col gap-3 max-lg:order-last lg:w-56 lg:shrink-0 lg:pb-3",
            TALL,
          )}
        >
          {column(null, "min-h-0 lg:flex-1")}
          {span === "day" ? (
            <section
              aria-label={columnName("week", sprint)}
              {...(returns
                ? dropOn(WEEK_LIST, () => dragged && giveBack(dragged))
                : null)}
              className={cn(
                BOX,
                "min-h-0 border border-black/[0.07] lg:flex-1",
                returns && over?.week === WEEK_LIST && "bg-good-soft",
              )}
            >
              <header className="px-4 pt-3 pb-2.5">
                <div className="flex items-center gap-2">
                  <h2 className="min-w-0 truncate text-sm font-semibold tracking-[-0.01em]">
                    {nameOf(sprint) || columnName("week", sprint)}
                  </h2>
                  <div className="-mr-2 ml-auto flex shrink-0">
                    {([-1, 1] as const).map((way) => (
                      <Button
                        key={way}
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={way < 0 ? "Week before" : "Week after"}
                        className="max-md:size-9"
                        onClick={() => showWeek(shift("week", sprint, way))}
                      >
                        {way < 0 ? <ChevronLeft /> : <ChevronRight />}
                      </Button>
                    ))}
                  </div>
                </div>
                <p className="text-muted-foreground truncate text-xs">
                  {nameOf(sprint) ? `${columnName("week", sprint)}, ` : ""}
                  {columnDays("week", sprint)}
                </p>
              </header>
              <ul className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-2 pb-2">
                {waiting.filter(matches).map((card) => (
                  <Card key={card.id} {...shared(card)} places={near} />
                ))}
                {waiting.length ? null : (
                  <li className="text-muted-foreground px-2 py-1 text-[13px]">
                    {sprintCards.length
                      ? "Every card is on a day"
                      : "Nothing planned for this week"}
                  </li>
                )}
              </ul>
            </section>
          ) : null}
        </div>
        <div className="relative min-w-0 flex-1">
          <div
            ref={strip}
            role="group"
            aria-label={PLAN_SPAN_LABEL[span]}
            className={cn(
              "-mx-4 flex scroll-px-4 [scrollbar-width:thin] gap-3 overflow-x-auto px-4 pb-3 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:h-full lg:scroll-px-0 lg:px-0",
              !dragged && "max-lg:snap-x",
            )}
          >
            {columns.map((week) =>
              column(
                week,
                cn(
                  "w-[78vw] max-w-72 shrink-0 snap-start max-lg:h-[60dvh] sm:w-60 lg:w-52",
                  week === first && "[scroll-initial-target:nearest]",
                ),
              ),
            )}
          </div>
          <Turn
            way={-1}
            onTurn={turn}
            className="absolute top-1/2 -left-4 z-10 rounded-full shadow-md max-lg:hidden"
          />
          <Turn
            way={1}
            onTurn={turn}
            className="absolute top-1/2 -right-4 z-10 rounded-full shadow-md max-lg:hidden"
          />
        </div>
      </div>
    </>
  );
}

const Turn = ({
  way,
  onTurn,
  className,
}: {
  way: -1 | 1;
  onTurn: (way: -1 | 1) => void;
  className: string;
}) => (
  <Button
    type="button"
    variant="outline"
    size="icon"
    aria-label={way < 0 ? "Show earlier" : "Show later"}
    className={cn("size-10 md:size-8", className)}
    onClick={() => onTurn(way)}
  >
    {way < 0 ? <ChevronLeft /> : <ChevronRight />}
  </Button>
);

const NowMark = () => (
  <span className="bg-gd-green/14 text-gd-green-ink shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium">
    Now
  </span>
);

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
