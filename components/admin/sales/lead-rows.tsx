"use client";

import {
  memo,
  startTransition,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Bell, ExternalLink } from "lucide-react";

import { useCanChange } from "@/components/admin/can-change";
import { HoverLink } from "@/components/admin/link-wait";
import { rowOpen } from "@/components/admin/row-open";
import {
  MeetingCell,
  type Move,
  ProfileCell,
  type Quick,
  StageCell,
  StarButton,
  starNote,
  TemperatureCell,
} from "@/components/admin/sales/lead-cells";
import { ask } from "@/components/admin/sales/ask";
import { FlagBadge } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TableCell, TableRow } from "@/components/ui/table";
import { dayKey } from "@/lib/booking/schedule";
import { cleanLinkedin } from "@/lib/sales/linkedin";
import { shortDay } from "@/lib/sales/status";
import type { Person, SalesOptions } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

export const ROW_LINE =
  "border-0 bg-[linear-gradient(var(--color-border),var(--color-border))] bg-[length:calc(100%-1.5rem)_1px] bg-[position:center_bottom] bg-no-repeat";

const PHONE = "(max-width: 767.98px)";

function watchScreen(onChange: () => void) {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function useScreen(): "phone" | "desk" | "both" {
  return useSyncExternalStore(
    watchScreen,
    () => (window.matchMedia(PHONE).matches ? "phone" : "desk"),
    () => "both",
  );
}

const FIRST_ROWS = 50;
const FULL_ROWS = 25;

// The first rows show at once. The rest follows when the page can be used.
export function useRowsShown(total: number, list: string) {
  const [full, setFull] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => startTransition(() => setFull(list)));
    return () => clearTimeout(timer);
  }, [list]);
  return full === list ? total : Math.min(FIRST_ROWS, total);
}

const watched = new WeakMap<Element, (near: boolean) => void>();
let watcher: IntersectionObserver | null = null;

function watchRow(row: Element, tell: (near: boolean) => void) {
  watcher ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries)
        watched.get(entry.target)?.(entry.isIntersecting);
    },
    { rootMargin: "1200px 0px" },
  );
  watched.set(row, tell);
  watcher.observe(row);
  return () => {
    watcher?.unobserve(row);
    watched.delete(row);
  };
}

// Leads far off screen are only a name, they become a full row before anyone gets there.
function useNear<T extends HTMLElement>(index: number) {
  const row = useRef<T>(null);
  const [near, setNear] = useState(index < FULL_ROWS);
  useEffect(() => {
    const element = row.current;
    if (!element) return;
    return watchRow(element, (now) => {
      if (!now && element.contains(document.activeElement)) return;
      startTransition(() => setNear(now));
    });
  }, []);
  return [row, near] as const;
}

const about = (lead: Person) =>
  [lead.jobTitle, lead.company].filter(Boolean).join(", ");

type Box = HTMLButtonElement | null;

export type RowTools = {
  quick: Quick;
  onMove: Move;
  onPick: (index: number, shift: boolean) => void;
  onStar: (index: number, shift: boolean) => void;
  setBox: (index: number, box: Box) => void;
  setStarBox: (index: number, box: Box) => void;
};

type RowProps = RowTools & {
  lead: Person;
  index: number;
  picked: boolean;
  starred: boolean;
  options: SalesOptions;
};

const clicks = (
  index: number,
  work: (index: number, shift: boolean) => void,
) => ({
  onMouseDown: (event: React.MouseEvent) => {
    if (event.shiftKey) event.preventDefault();
  },
  onClick: (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    work(index, event.shiftKey);
  },
});

const RowCells = memo(function RowCells({
  lead,
  index,
  starred,
  options,
  quick,
  onMove,
  onStar,
  setStarBox,
}: Omit<RowProps, "picked" | "onPick" | "setBox">) {
  return (
    <>
      <TableCell data-stay className="w-9 cursor-default px-0">
        <StarButton
          on={starred}
          name={lead.fullName || "this lead"}
          note={starNote(lead, starred, options.settings.timezone)}
          ref={(box) => setStarBox(index, box)}
          {...clicks(index, onStar)}
        />
      </TableCell>
      <TableCell className="py-2.5">
        <PersonLink lead={lead} />
      </TableCell>
      <TableCell>
        <div className="flex flex-col items-start">
          <StageCell
            lead={lead}
            today={options.today}
            quick={quick}
            onMove={onMove}
          />
          <span className="flex items-center gap-2">
            <FlagBadge lead={lead} />
            <MeetingCell lead={lead} timezone={options.settings.timezone} />
          </span>
        </div>
      </TableCell>
      <TableCell>
        <TemperatureCell lead={lead} quick={quick} />
      </TableCell>
      <TableCell>
        <ProfileCell lead={lead} options={options} quick={quick} />
      </TableCell>
      <TableCell className="text-muted-foreground pr-3 text-right text-[13px] tabular-nums @max-4xl:hidden">
        {shortDay(dayKey(lead.createdAt, options.settings.timezone))}
      </TableCell>
    </>
  );
});

export const LeadRow = memo(function LeadRow({
  picked,
  onPick,
  setBox,
  ...cells
}: RowProps) {
  const canChange = useCanChange();
  const [row, near] = useNear<HTMLTableRowElement>(cells.index);
  return (
    <TableRow
      ref={row}
      {...rowOpen}
      data-state={picked ? "selected" : undefined}
      className={cn(
        ROW_LINE,
        "cursor-pointer",
        cells.lead.flag === "no_show"
          ? "bg-bad-faint hover:bg-bad-soft has-aria-expanded:bg-bad-soft"
          : "hover:bg-muted has-aria-expanded:bg-muted",
        "data-[state=selected]:bg-gd-green/[0.07]",
      )}
    >
      {near ? (
        <>
          {canChange ? (
            <TableCell data-stay className="cursor-default pl-3">
              <Checkbox
                checked={picked}
                aria-label={`Select ${cells.lead.fullName}`}
                ref={(box) => setBox(cells.index, box)}
                {...clicks(cells.index, onPick)}
              />
            </TableCell>
          ) : null}
          <RowCells {...cells} />
        </>
      ) : (
        <TableCell colSpan={canChange ? 7 : 6} className="h-[60px] py-0">
          {cells.lead.fullName} {about(cells.lead)}
        </TableCell>
      )}
    </TableRow>
  );
});

export const LeadItem = memo(function LeadItem({
  lead,
  index,
  picked,
  starred,
  options,
  quick,
  onMove,
  onPick,
  onStar,
}: RowProps) {
  const canChange = useCanChange();
  const [row, near] = useNear<HTMLLIElement>(index);
  if (!near)
    return (
      <li ref={row} className="h-[100px] truncate py-3.5">
        {lead.fullName} {about(lead)}
      </li>
    );
  return (
    <li
      ref={row}
      {...rowOpen}
      className={cn(
        "flex cursor-pointer gap-3 py-3.5",
        lead.flag === "no_show" && "bg-bad-faint -mx-3 rounded-xl px-3",
      )}
    >
      {canChange ? (
        <Checkbox
          checked={picked}
          aria-label={`Select ${lead.fullName}`}
          {...clicks(index, onPick)}
          className="mt-0.5"
        />
      ) : null}
      <div className="min-w-0 flex-1">
        <PersonLink lead={lead} />
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 pl-1.5">
          <StageCell
            lead={lead}
            today={options.today}
            quick={quick}
            onMove={onMove}
          />
          <TemperatureCell lead={lead} quick={quick} />
          <FlagBadge lead={lead} />
          <MeetingCell lead={lead} timezone={options.settings.timezone} />
        </div>
      </div>
      <StarButton
        on={starred}
        name={lead.fullName || "this lead"}
        note={starNote(lead, starred, options.settings.timezone)}
        className="-mt-1 -mr-1"
        {...clicks(index, onStar)}
      />
    </li>
  );
});

export function PersonLink({ lead }: { lead: Person }) {
  const profile = cleanLinkedin(lead.linkedinUrl);
  const canChange = useCanChange();
  const small =
    "hover:text-foreground size-6 shrink-0 rounded-md text-[#87928c] [&_svg]:size-3.5";
  return (
    <>
      <span className="group/name flex min-w-0 items-center gap-1">
        <HoverLink
          data-open
          href={`/sales/people/${lead.id}`}
          className="focus-visible:ring-ring/50 truncate rounded text-[15px] leading-5 font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3"
        >
          {lead.fullName || "No name"}
        </HoverLink>
        {profile ? (
          <Button asChild variant="ghost" size="icon-sm" className={small}>
            <a
              href={profile}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${lead.fullName || "this lead"} on LinkedIn`}
              title="Open LinkedIn profile"
            >
              <ExternalLink />
            </a>
          </Button>
        ) : null}
        {canChange ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Remind me about ${lead.fullName || "this lead"}`}
            title="Remind me"
            onClick={() =>
              ask({
                kind: "remind",
                lead: { id: lead.id, name: lead.fullName },
              })
            }
            className={cn(
              small,
              "opacity-0 transition-opacity duration-150 group-hover/name:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100",
            )}
          >
            <Bell />
          </Button>
        ) : null}
      </span>
      <span className="text-muted-foreground block truncate text-xs">
        {about(lead)}
      </span>
    </>
  );
}
