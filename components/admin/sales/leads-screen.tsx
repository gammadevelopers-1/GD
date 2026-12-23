"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  Contact,
  Download,
  ExternalLink,
  FileUp,
  MoreHorizontal,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { useCanChange, WriteOnly } from "@/components/admin/can-change";
import {
  changeLeads,
  leadIds,
  type BulkChange,
} from "@/app/(admin)/sales/actions";
import { CsvDrop, holdFile } from "@/components/admin/sales/csv-drop";
import { FilterBar } from "@/components/admin/sales/filter-bar";
import {
  BackLink,
  Blank,
  RING,
  SalesHeading,
  ToneBadge,
} from "@/components/admin/sales/parts";
import { keepWalk } from "@/components/admin/sales/lead-walk";
import { useRangePick } from "@/components/admin/sales/use-range-pick";
import {
  ProfileCell,
  MeetingCell,
  StarButton,
  StageCell,
  TemperatureCell,
  type Quick,
} from "@/components/admin/sales/lead-cells";
import { useMoveLead } from "@/components/admin/sales/use-move-lead";
import { FormEnd, PersonForm } from "@/components/admin/sales/person-form";
import { HoverLink, WaitIcon } from "@/components/admin/link-wait";
import { useGo, useGoal, WaitArea } from "@/components/admin/sales/nav";
import { LeadRowsSkeleton } from "@/components/admin/sales/skeletons";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Choose,
  FormDialog,
  FormField,
  ConfirmButton,
} from "@/components/admin/sales/controls";
import { Spinner } from "@/components/ui/spinner";
import { Kbd } from "@/components/ui/kbd";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
} from "@/components/ui/pagination";
import { dayKey } from "@/lib/booking/schedule";
import {
  filterParams,
  LEAD_SORTS,
  PAGE_SIZE,
  PAGE_SIZES,
  type LeadFilters,
  readSort,
  type LeadSort,
} from "@/lib/sales/filters";
import {
  STAGE_LABEL,
  TEMPERATURE_LABEL,
  TEMPERATURES,
  type Stage,
} from "@/lib/sales/stages";
import { shortDay } from "@/lib/sales/status";
import { cleanLinkedin } from "@/lib/sales/linkedin";
import type { CampaignRow, Person, SalesOptions } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const MAX_PICK = 10_000;

const COLUMNS = [
  ["Name", ""],
  ["Stage", "w-[19.75%]"],
  ["Temperature", "w-[19.75%]"],
  ["Profile", "w-[19.75%]"],
  ["Added", "w-18 pr-3 text-right @max-4xl:hidden"],
] as const;

const ROW_LINE =
  "border-0 bg-[linear-gradient(var(--color-border),var(--color-border))] bg-[length:calc(100%-1.5rem)_1px] bg-[position:center_bottom] bg-no-repeat";

const count = (value: number) => value.toLocaleString("en-US");

type Sweep = {
  start: number;
  anchor: number;
  cursor: number;
  on: boolean;
  base: ReadonlySet<string> | null;
};

function SortBy({
  path,
  sort,
  onChange,
}: {
  path: string;
  sort: LeadSort;
  onChange: (value: string) => void;
}) {
  const { goal } = useGoal(path);
  return (
    <Choose
      label="Sort"
      className="sm:w-auto"
      value={goal ? readSort(Object.fromEntries(goal)) : sort}
      onChange={onChange}
      options={Object.entries(LEAD_SORTS).map(([value, label]) => ({
        value,
        label,
      }))}
    />
  );
}

export function LeadsScreen({
  campaign,
  leads,
  total,
  dormant,
  page,
  size,
  sort,
  filters,
  options,
  canRemove,
  canImport,
}: {
  campaign: CampaignRow;
  leads: Person[];
  total: number;
  dormant: number;
  page: number;
  size: number;
  sort: LeadSort;
  filters: LeadFilters;
  options: SalesOptions;
  canRemove: boolean;
  canImport: boolean;
}) {
  const router = useRouter();
  const path = `/sales/campaigns/${campaign.id}`;
  const go = useGo();
  const canChange = useCanChange();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [anchor, setAnchor] = useState<number | null>(null);
  const [selecting, startSelecting] = useTransition();
  const boxes = useRef<(HTMLButtonElement | null)[]>([]);
  const sweep = useRef<Sweep | null>(null);
  const [adding, setAdding] = useState(false);
  const [changing, setChanging] = useState(false);
  const { pending, save } = useSave();
  const { save: saveOne } = useSave();
  const { move, dialog } = useMoveLead();
  const quick: Quick = (work, notice, soon) =>
    saveOne(work, { notice, soon, loud: true });

  const starredNow = () =>
    new Set(leads.filter((lead) => lead.starred).map((lead) => lead.id));
  const [stars, setStars] = useState<ReadonlySet<string>>(starredNow);
  const [starsFrom, setStarsFrom] = useState(leads);
  if (starsFrom !== leads) {
    setStarsFrom(leads);
    setStars(starredNow());
  }
  const waiting = useRef(new Map<string, boolean>());
  const saveStars = () => {
    const changes = [...waiting.current];
    waiting.current.clear();
    for (const on of [true, false]) {
      const ids = changes.filter(([, value]) => value === on).map(([id]) => id);
      if (!ids.length) continue;
      const word = on ? "Starred" : "Unstarred";
      saveOne(
        () => changeLeads(ids, { kind: "star", value: on ? "on" : "off" }),
        {
          notice: ids.length === 1 ? word : `${word} ${ids.length} leads`,
          loud: true,
        },
      );
    }
  };
  const starPick = useRangePick(
    leads.map((lead) => lead.id),
    stars,
    (next) => {
      for (const lead of leads)
        if (next.has(lead.id) !== stars.has(lead.id))
          waiting.current.set(lead.id, next.has(lead.id));
      setStars(next);
    },
  );
  const flushStars = useEffectEvent(() => {
    if (waiting.current.size) saveStars();
  });
  useEffect(() => {
    const up = (event: KeyboardEvent) => {
      if (event.key === "Shift") flushStars();
    };
    const away = () => flushStars();
    window.addEventListener("keyup", up);
    window.addEventListener("blur", away);
    return () => {
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", away);
    };
  }, []);
  const starProps = (index: number, keyboard: boolean) => {
    const { ref, onMouseDown, onClick } = starPick.box(index);
    return {
      ref: keyboard ? ref : undefined,
      onMouseDown,
      onClick: (event: React.MouseEvent) => {
        onClick(event);
        if (!event.shiftKey) saveStars();
      },
    };
  };

  const scoped = { ...filters, campaign: campaign.id };
  const params = filterParams(filters);
  if (sort !== "newest") params.set("sort", sort);
  if (size !== PAGE_SIZE) params.set("size", String(size));
  const keep: Record<string, string> = {};
  if (sort !== "newest") keep.sort = sort;
  if (size !== PAGE_SIZE) keep.size = String(size);
  const link = (change: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(change)) next.set(key, value);
    const text = next.toString();
    return text ? `${path}?${text}` : path;
  };

  const toPage = (to: number) => {
    window.scrollTo({ top: 0 });
    go(link({ page: String(to) }));
  };

  const pages = Math.max(1, Math.ceil(total / size));
  const start = (page - 1) * size;
  const all = leads.length > 0 && leads.every((lead) => picked.has(lead.id));
  const none = () => {
    setPicked(new Set());
    setAnchor(null);
  };
  const filtered = filterParams(filters).size > 0;

  const mark = (ids: Iterable<string>, on: boolean) =>
    setPicked((before) => {
      const next = new Set(before);
      for (const id of ids)
        if (on) next.add(id);
        else next.delete(id);
      return next;
    });

  const fetchIds = async (from: number, count: number) => {
    const ids: string[] = [];
    const end = from + Math.min(count, MAX_PICK);
    for (let at = from; at < end; at += 1000)
      ids.push(...(await leadIds(scoped, sort, at, Math.min(1000, end - at))));
    return ids;
  };

  const grab = (from: number, count: number, on: boolean) =>
    startSelecting(async () => {
      try {
        mark(await fetchIds(from, count), on);
      } catch {
        toast.error("Could not pick those leads. Try again.");
      }
    });

  const pickRow = (index: number, shift: boolean) => {
    const at = start + index;
    const on = !picked.has(leads[index].id);
    if (shift && anchor !== null && anchor !== at) {
      const from = Math.min(anchor, at);
      const to = Math.max(anchor, at);
      if (from >= start && to < start + leads.length)
        mark(
          leads.slice(from - start, to - start + 1).map((lead) => lead.id),
          on,
        );
      else grab(from, to - from + 1, on);
    } else mark([leads[index].id], on);
    setAnchor(at);
    sweep.current = { start, anchor: index, cursor: index, on, base: null };
  };

  const onKeys = (event: React.KeyboardEvent) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const from = boxes.current.findIndex(
      (box) => box && box === document.activeElement,
    );
    if (from < 0 || from >= leads.length) return;
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    const to = Math.min(leads.length - 1, Math.max(0, from + step));
    boxes.current[to]?.focus();
    if (!event.shiftKey) {
      sweep.current = null;
      return;
    }
    let now = sweep.current;
    if (!now || now.start !== start || now.cursor !== from)
      now = {
        start,
        anchor: from,
        cursor: from,
        on: !picked.has(leads[from].id),
        base: picked,
      };
    const base = now.base ?? picked;
    sweep.current = { ...now, cursor: to, base };
    const next = new Set(base);
    for (
      let at = Math.min(now.anchor, to);
      at <= Math.max(now.anchor, to);
      at += 1
    )
      if (now.on) next.add(leads[at].id);
      else next.delete(leads[at].id);
    setPicked(next);
    setAnchor(start + to);
  };

  const ids = leads.map((lead) => lead.id).join();
  const back = page > 1 ? link({ page: String(page) }) : link({});
  const onward = page < pages ? link({ page: String(page + 1) }) : null;
  useEffect(() => {
    keepWalk({
      ids: ids ? ids.split(",") : [],
      back,
      start,
      total,
      next: onward,
    });
  }, [ids, back, start, total, onward]);

  const rowPick = (index: number) => ({
    onMouseDown: (event: React.MouseEvent) => {
      if (event.shiftKey) event.preventDefault();
    },
    onClick: (event: React.MouseEvent) => {
      event.preventDefault();
      pickRow(index, event.shiftKey);
    },
  });

  const run = (change: BulkChange, done?: () => void) =>
    save(
      async () => {
        const ids = [...picked];
        let changed = 0;
        let failed = 0;
        let problem: string | null = null;
        for (let at = 0; at < ids.length; at += 1000) {
          const answer = await changeLeads(ids.slice(at, at + 1000), change);
          if (!answer.ok) {
            if (!changed) return answer;
            return {
              ok: true as const,
              data: {
                changed,
                failed: ids.length - changed,
                problem: answer.message,
              },
            };
          }
          changed += answer.data.changed;
          failed += answer.data.failed;
          problem ??= answer.data.problem;
        }
        return { ok: true as const, data: { changed, failed, problem } };
      },
      {
        loud: true,
        done: (result) => {
          none();
          done?.();
          if (result.failed)
            toast.warning(
              `${result.changed} changed, ${result.failed} not changed. ${result.problem ?? ""}`,
            );
          else
            toast.success(
              result.changed === 1
                ? "1 lead changed"
                : `${result.changed} leads changed`,
            );
        },
      },
    );

  return (
    <div className="mx-auto max-w-6xl">
      <BackLink href="/sales/campaigns">Campaigns</BackLink>
      <SalesHeading
        title={campaign.name || "Untitled campaign"}
        note={
          campaign.archived ? (
            <ToneBadge tone="warning">Archived</ToneBadge>
          ) : null
        }
        below={
          <>
            {count(total)} {total === 1 ? "lead" : "leads"}
            {dormant ? (
              <Link
                href={link({ stage: "dormant" })}
                onNavigate={(event) => {
                  event.preventDefault();
                  go(link({ stage: "dormant" }));
                }}
                className={cn(
                  "hover:text-foreground ml-3 rounded underline underline-offset-4",
                  RING,
                )}
              >
                {count(dormant)} dormant
              </Link>
            ) : null}
          </>
        }
      >
        <WriteOnly>
          <Button type="button" size="lg" onClick={() => setAdding(true)}>
            <Plus data-icon="inline-start" />
            Add person
          </Button>
        </WriteOnly>
        {canImport ? (
          <Button asChild variant="outline" size="lg">
            <HoverLink
              href={`/sales/import?campaign=${campaign.id}`}
              mark={false}
            >
              <WaitIcon icon={FileUp} data-icon="inline-start" />
              Import CSV
            </HoverLink>
          </Button>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon-lg"
              aria-label="More"
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-44">
            <DropdownMenuItem asChild>
              <a href={`/api/sales/export?${filterParams(scoped)}`} download>
                <Download />
                Export CSV
              </a>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SalesHeading>

      {leads.length || filtered ? (
        <FilterBar
          path={path}
          filters={filters}
          options={options}
          keep={keep}
          withStage
          withCampaign={false}
          end={
            <SortBy
              path={path}
              sort={sort}
              onChange={(value) => go(link({ sort: value }), true)}
            />
          }
        />
      ) : null}

      <WaitArea path={path} fallback={<LeadRowsSkeleton />}>
        {leads.length ? (
          <>
            <div
              onKeyDown={(event) => {
                onKeys(event);
                starPick.onKeyDown(event);
              }}
              className="@container -mx-3 hidden md:block"
            >
              <Table className="table-fixed">
                <TableHeader className="[&_tr]:border-0">
                  <TableRow className={cn(ROW_LINE, "hover:bg-transparent")}>
                    {canChange ? (
                      <TableHead className="w-10 pl-3">
                        <Checkbox
                          checked={all}
                          aria-label="Select this page"
                          onCheckedChange={() => {
                            mark(
                              leads.map((lead) => lead.id),
                              !all,
                            );
                            setAnchor(null);
                          }}
                        />
                      </TableHead>
                    ) : null}
                    <TableHead className="w-9 px-0">
                      <span className="sr-only">Star</span>
                    </TableHead>
                    {COLUMNS.map(([head, width]) => (
                      <TableHead
                        key={head}
                        className={cn(
                          "text-muted-foreground text-[13px] font-normal",
                          width,
                        )}
                      >
                        {head}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {leads.map((lead, index) => (
                    <TableRow
                      key={lead.id}
                      data-state={picked.has(lead.id) ? "selected" : undefined}
                      className={cn(
                        ROW_LINE,
                        "hover:bg-muted has-aria-expanded:bg-muted data-[state=selected]:bg-gd-green/[0.07]",
                      )}
                    >
                      {canChange ? (
                        <TableCell className="pl-3">
                          <Checkbox
                            checked={picked.has(lead.id)}
                            aria-label={`Select ${lead.fullName}`}
                            ref={(box) => {
                              boxes.current[index] = box;
                            }}
                            {...rowPick(index)}
                          />
                        </TableCell>
                      ) : null}
                      <TableCell className="w-9 px-0">
                        <StarButton
                          on={stars.has(lead.id)}
                          name={lead.fullName || "this lead"}
                          {...starProps(index, true)}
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
                            onMove={move}
                          />
                          <MeetingCell
                            lead={lead}
                            timezone={options.settings.timezone}
                          />
                        </div>
                      </TableCell>
                      <TableCell>
                        <TemperatureCell lead={lead} quick={quick} />
                      </TableCell>
                      <TableCell>
                        <ProfileCell
                          lead={lead}
                          options={options}
                          quick={quick}
                        />
                      </TableCell>
                      <TableCell className="text-muted-foreground pr-3 text-right text-[13px] tabular-nums @max-4xl:hidden">
                        {shortDay(
                          dayKey(lead.createdAt, options.settings.timezone),
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <ul className="divide-border divide-y md:hidden">
              {leads.map((lead, index) => (
                <li key={lead.id} className="flex gap-3 py-3.5">
                  {canChange ? (
                    <Checkbox
                      checked={picked.has(lead.id)}
                      aria-label={`Select ${lead.fullName}`}
                      {...rowPick(index)}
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
                        onMove={move}
                      />
                      <TemperatureCell lead={lead} quick={quick} />
                      <MeetingCell
                        lead={lead}
                        timezone={options.settings.timezone}
                      />
                    </div>
                  </div>
                  <StarButton
                    on={stars.has(lead.id)}
                    name={lead.fullName || "this lead"}
                    className="-mt-1 -mr-1"
                    {...starProps(index, false)}
                  />
                </li>
              ))}
            </ul>

            {total > PAGE_SIZE ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-muted-foreground flex items-center gap-3 text-[13px] tabular-nums">
                  <span className="whitespace-nowrap">
                    {count(start + 1)} to {count(start + leads.length)} of{" "}
                    {count(total)}
                  </span>
                  <Choose
                    label="Leads per page"
                    className="w-auto"
                    value={String(size)}
                    onChange={(value) => go(link({ size: value }), true)}
                    options={PAGE_SIZES.map((value) => ({
                      value: String(value),
                      label: `${value} per page`,
                    }))}
                  />
                </div>
                {pages > 1 ? (
                  <Pagination className="mx-0 w-auto">
                    <PaginationContent className="gap-2">
                      {page > 1 ? (
                        <PaginationItem>
                          <Button
                            type="button"
                            variant="outline"
                            size="lg"
                            onClick={() => toPage(page - 1)}
                          >
                            <ChevronLeft data-icon="inline-start" />
                            Back
                          </Button>
                        </PaginationItem>
                      ) : null}
                      {page < pages ? (
                        <PaginationItem>
                          <Button
                            type="button"
                            variant="outline"
                            size="lg"
                            onClick={() => toPage(page + 1)}
                          >
                            Next
                            <ChevronRight data-icon="inline-end" />
                          </Button>
                        </PaginationItem>
                      ) : null}
                    </PaginationContent>
                  </Pagination>
                ) : null}
              </div>
            ) : null}
          </>
        ) : !filtered && canImport ? (
          <CsvDrop
            className="min-h-72"
            onFile={(file) => {
              holdFile(file);
              router.push(`/sales/import?campaign=${campaign.id}`);
            }}
          />
        ) : (
          <Blank
            icon={Contact}
            title={
              filtered ? "No leads match" : "No leads in this campaign yet"
            }
            text={
              filtered
                ? "Change or clear the filters."
                : canChange
                  ? "Add one person."
                  : "They show up here once they are added."
            }
          />
        )}
      </WaitArea>

      {picked.size ? (
        <div
          role="status"
          className={cn(
            "bg-card animate-in fade-in-0 slide-in-from-bottom-2 sticky bottom-4 z-20 mx-auto mt-6 flex w-fit max-w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border py-2 pr-2 pl-4 text-sm shadow-[0_12px_32px_-8px_rgba(23,32,27,0.28)] duration-200",
            (pending || selecting) && "opacity-70",
          )}
        >
          <span className="font-medium whitespace-nowrap tabular-nums">
            {count(picked.size)} selected
          </span>
          {selecting || pending ? (
            <span className="text-muted-foreground flex items-center gap-1.5">
              <Spinner />
              {pending ? "Saving" : "Picking"}
            </span>
          ) : all && picked.size < Math.min(total, MAX_PICK) ? (
            <Button
              type="button"
              variant="link"
              className="text-foreground px-0 underline"
              disabled={pending}
              onClick={() => grab(0, total, true)}
            >
              Select all {count(Math.min(total, MAX_PICK))}
            </Button>
          ) : (
            <span className="text-muted-foreground hidden items-center gap-1.5 text-xs md:flex">
              <Kbd>Shift</Kbd> + click picks many at once
            </span>
          )}
          <span className="ml-auto flex items-center gap-1.5">
            <Button
              type="button"
              size="lg"
              disabled={pending}
              onClick={() => setChanging(true)}
            >
              Change
            </Button>
            {canRemove ? (
              <ConfirmButton
                variant="ghost"
                size="lg"
                question={`Remove ${picked.size === 1 ? "this lead" : `these ${picked.size} leads`} from Sales?`}
                note="Importing the same LinkedIn profile later brings a lead back."
                confirm="Remove"
                pending={pending}
                onConfirm={() => run({ kind: "remove" })}
              >
                <Trash2 data-icon="inline-start" />
                Remove
              </ConfirmButton>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon-lg"
              aria-label="Clear selection"
              onClick={none}
            >
              <X />
            </Button>
          </span>
        </div>
      ) : null}

      {dialog}
      <FormDialog
        open={adding}
        onClose={() => setAdding(false)}
        title="Add person"
        wide
      >
        <PersonForm
          campaignId={campaign.id}
          options={options}
          onDone={(id) => router.push(`/sales/people/${id}`)}
          onCancel={() => setAdding(false)}
        />
      </FormDialog>
      <FormDialog
        open={changing}
        onClose={() => setChanging(false)}
        title={
          picked.size === 1 ? "Change 1 lead" : `Change ${picked.size} leads`
        }
      >
        <BulkForm
          options={options}
          pending={pending}
          onCancel={() => setChanging(false)}
          onSave={(change) => run(change, () => setChanging(false))}
        />
      </FormDialog>
    </div>
  );
}

function PersonLink({ lead }: { lead: Person }) {
  const profile = cleanLinkedin(lead.linkedinUrl);
  return (
    <>
      <span className="flex min-w-0 items-center gap-1">
        <HoverLink
          href={`/sales/people/${lead.id}`}
          className="focus-visible:ring-ring/50 truncate rounded text-[15px] leading-5 font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3"
        >
          {lead.fullName || "No name"}
        </HoverLink>
        {profile ? (
          <Button
            asChild
            variant="ghost"
            size="icon-sm"
            className="hover:text-foreground size-6 shrink-0 rounded-md text-[#87928c] [&_svg]:size-3.5"
          >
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
      </span>
      <span className="text-muted-foreground block truncate text-xs">
        {[lead.jobTitle, lead.company].filter(Boolean).join(", ")}
      </span>
    </>
  );
}

const BULK_STAGES = [
  "sourced",
  "request_sent",
  "connected",
  "messaged",
  "replied",
  "lost",
  "nurture",
  "dormant",
] as const satisfies readonly Stage[];

const CHANGES = {
  stage: "Stage",
  star: "Star",
  temperature: "Temperature",
  profile: "Our LinkedIn profile",
  campaign: "Campaign",
} as const;

function BulkForm({
  options,
  pending,
  onCancel,
  onSave,
}: {
  options: SalesOptions;
  pending: boolean;
  onCancel: () => void;
  onSave: (change: BulkChange) => void;
}) {
  const choices = {
    stage: BULK_STAGES.map((stage) => ({
      value: stage,
      label: STAGE_LABEL[stage],
    })),
    star: [
      { value: "on", label: "Starred" },
      { value: "off", label: "Not starred" },
    ],
    temperature: TEMPERATURES.map((value) => ({
      value,
      label: TEMPERATURE_LABEL[value],
    })),
    profile: options.profiles
      .filter((item) => !item.archived)
      .map(({ id, name }) => ({ value: id, label: name })),
    campaign: options.campaigns
      .filter((item) => !item.archived)
      .map(({ id, name }) => ({ value: id, label: name })),
  };
  const kinds = (Object.keys(CHANGES) as (keyof typeof CHANGES)[]).filter(
    (item) => choices[item].length,
  );
  const [kind, setKind] = useState<keyof typeof CHANGES>("stage");
  const [value, setValue] = useState<string>("request_sent");
  const pick = (next: string) => setValue(next);

  return (
    <form
      className="space-y-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(
          kind === "stage" ? { kind, value, fields: {} } : { kind, value },
        );
      }}
    >
      <div className="grid gap-3.5 sm:grid-cols-2">
        <FormField label="Change">
          <Choose
            label="Change"
            value={kind}
            onChange={(next) => {
              const what = next as keyof typeof CHANGES;
              setKind(what);
              pick(choices[what][0].value);
            }}
            options={kinds.map((item) => ({
              value: item,
              label: CHANGES[item],
            }))}
          />
        </FormField>
        <FormField label="To">
          <Choose
            label="To"
            value={value}
            onChange={(next) => pick(next)}
            options={choices[kind]}
          />
        </FormField>
      </div>
      <FormEnd
        pending={pending}
        label="Change"
        problem={null}
        onCancel={onCancel}
      />
    </form>
  );
}
