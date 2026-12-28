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
import { Contact, Download, FileUp, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { useCanChange, WriteOnly } from "@/components/admin/can-change";
import {
  changeLeads,
  leadIds,
  type BulkChange,
  type LeadChange,
} from "@/app/(admin)/sales/actions";
import { PageBack } from "@/components/admin/page-back";
import { RowActions } from "@/components/admin/row-actions";
import { CsvDrop, holdFile } from "@/components/admin/sales/csv-drop";
import { FilterBar } from "@/components/admin/sales/filter-bar";
import {
  Blank,
  RING,
  SalesHeading,
  ToneBadge,
} from "@/components/admin/sales/parts";
import { keepWalk } from "@/components/admin/sales/lead-walk";
import { PageTurn } from "@/components/admin/sales/pager";
import { ProfilePicker } from "@/components/admin/sales/profile-picker";
import { useRangePick } from "@/components/admin/sales/use-range-pick";
import type { Quick } from "@/components/admin/sales/lead-cells";
import {
  LeadItem,
  LeadRow,
  ROW_LINE,
  type RowTools,
  useRowsShown,
  useScreen,
} from "@/components/admin/sales/lead-rows";
import { useMoveLead } from "@/components/admin/sales/use-move-lead";
import { FormEnd, PersonForm } from "@/components/admin/sales/person-form";
import { HoverLink, WaitIcon } from "@/components/admin/link-wait";
import { useGo, useGoal, WaitArea } from "@/components/admin/sales/nav";
import { LeadRowsSkeleton } from "@/components/admin/sales/skeletons";
import { useSteady } from "@/components/admin/sales/use-steady";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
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
  filterParams,
  LEAD_SORTS,
  PAGE_SIZE,
  PAGE_SIZES,
  type LeadFilters,
  readSort,
  type LeadSort,
  SIZE_COOKIE,
} from "@/lib/sales/filters";
import {
  STAGE_LABEL,
  STAGES,
  TEMPERATURE_LABEL,
  TEMPERATURES,
  type Stage,
} from "@/lib/sales/stages";
import type {
  CampaignRow,
  Person,
  SalesOptions,
  StageCounts,
} from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const MAX_PICK = 10_000;

const COLUMNS = [
  ["Name", ""],
  ["Stage", "w-[19.75%]"],
  ["Temperature", "w-[19.75%]"],
  ["Profile", "w-[19.75%]"],
  ["Added", "w-18 pr-3 text-right @max-4xl:hidden"],
] as const;

const count = (value: number) => value.toLocaleString("en-US");

// Remembered on this device, for every campaign.
function keepSize(value: string) {
  document.cookie = `${SIZE_COOKIE}=${value}; path=/; max-age=31536000; samesite=lax`;
}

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
  stages,
  page,
  size,
  sort,
  filters,
  options,
  canRemove,
  canImport,
  everyone,
}: {
  campaign: CampaignRow;
  leads: Person[];
  total: number;
  dormant: number;
  stages: StageCounts;
  page: number;
  size: number;
  sort: LeadSort;
  filters: LeadFilters;
  options: SalesOptions;
  canRemove: boolean;
  canImport: boolean;
  everyone: boolean;
}) {
  const router = useRouter();
  const path = `/sales/campaigns/${campaign.id}`;
  const go = useGo();
  const canChange = useCanChange();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [anchor, setAnchor] = useState<{ at: number; id: string } | null>(null);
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

  // Star clicks the server has not sent back yet.
  const [clicked, setClicked] = useState<ReadonlyMap<string, boolean>>(
    new Map(),
  );
  const [starsFrom, setStarsFrom] = useState(leads);
  if (starsFrom !== leads) {
    setStarsFrom(leads);
    const real = new Map(leads.map((lead) => [lead.id, !!lead.starred]));
    setClicked(
      new Map(
        [...clicked].filter(([id, on]) => real.has(id) && real.get(id) !== on),
      ),
    );
  }
  const stars = new Set(
    leads
      .filter((lead) => clicked.get(lead.id) ?? lead.starred)
      .map((lead) => lead.id),
  );
  const putBack = (ids: string[], on: boolean) =>
    setClicked((before) => {
      const next = new Map(before);
      for (const id of ids) if (next.get(id) === on) next.delete(id);
      return next;
    });
  const sendStars = (ids: string[], on: boolean) => {
    const word = on ? "Starred" : "Unstarred";
    const text = ids.length === 1 ? word : `${word} ${ids.length} leads`;
    saveOne(
      async () => {
        try {
          const result = await changeLeads(ids, {
            kind: "star",
            value: on ? "on" : "off",
          });
          if (!result.ok) putBack(ids, on);
          return result;
        } catch (error) {
          putBack(ids, on);
          throw error;
        }
      },
      {
        loud: true,
        done: () => {
          if (on) toast.success(text);
          else
            toast.success(text, {
              action: { label: "Undo", onClick: () => sendStars(ids, true) },
            });
        },
      },
    );
  };
  const waiting = useRef(new Map<string, boolean>());
  const saveStars = () => {
    const changes = [...waiting.current];
    waiting.current.clear();
    for (const on of [true, false]) {
      const ids = changes.filter(([, value]) => value === on).map(([id]) => id);
      if (!ids.length) continue;
      sendStars(ids, on);
    }
  };
  const starPick = useRangePick(
    leads.map((lead) => lead.id),
    stars,
    (next) => {
      const now = new Map(clicked);
      for (const { id } of leads)
        if (next.has(id) !== stars.has(id)) {
          waiting.current.set(id, next.has(id));
          now.set(id, next.has(id));
        }
      setClicked(now);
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
  const star = (index: number, shift: boolean) => {
    starPick.pick(index, shift);
    if (!shift) saveStars();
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
  const showSize = (value: string) => {
    keepSize(value);
    go(link({ size: value }), true);
  };

  const toPage = (to: number) => {
    window.scrollTo({ top: 0 });
    go(link({ page: String(to) }));
  };

  // Dormant leads have their own number next to the title.
  const every = STAGES.filter((stage) => stage !== "dormant").reduce(
    (sum, stage) => sum + (stages[stage] ?? 0),
    0,
  );
  const worked = every - (stages.sourced ?? 0);
  const workedOn = every ? (
    <>
      <span className="text-foreground font-medium">{count(worked)}</span> of{" "}
      {count(every)} worked on
    </>
  ) : null;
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

  const anchorAt = () => {
    if (!anchor) return null;
    const here = leads.findIndex((lead) => lead.id === anchor.id);
    if (here >= 0) return start + here;
    const moved = anchor.at >= start && anchor.at < start + leads.length;
    return moved ? null : anchor.at;
  };

  const pickRow = (index: number, shift: boolean) => {
    const at = start + index;
    const on = !picked.has(leads[index].id);
    const first = anchorAt();
    if (shift && first !== null && first !== at) {
      const from = Math.min(first, at);
      const to = Math.max(first, at);
      if (from >= start && to < start + leads.length)
        mark(
          leads.slice(from - start, to - start + 1).map((lead) => lead.id),
          on,
        );
      else grab(from, to - from + 1, on);
    } else mark([leads[index].id], on);
    setAnchor({ at, id: leads[index].id });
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
    setAnchor({ at: start + to, id: leads[to].id });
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

  const screen = useScreen();
  const shown = useRowsShown(
    leads.length,
    link({ page: String(page), size: "" }),
  );
  const ready = shown < leads.length ? leads.slice(0, shown) : leads;
  // Keeps the page as long as the full list, so going back lands on the same lead.
  const rest = (row: number) =>
    ready === leads ? null : (
      <div aria-hidden style={{ height: (leads.length - shown) * row }} />
    );
  const tools: RowTools = {
    quick: useSteady(quick),
    onMove: useSteady(move),
    onPick: useSteady(pickRow),
    onStar: useSteady(star),
    setBox: useSteady((index: number, box: HTMLButtonElement | null) => {
      boxes.current[index] = box;
    }),
    setStarBox: useSteady(starPick.setBox),
  };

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
      <PageBack href="/sales/campaigns" label="Campaigns" />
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
            {workedOn ? (
              <span className="ml-3 sm:hidden">{workedOn}</span>
            ) : null}
          </>
        }
      >
        <WriteOnly>
          <Button
            type="button"
            variant="admin-cta"
            size="lg"
            onClick={() => setAdding(true)}
          >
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
        <RowActions
          name={campaign.name}
          actions={[
            {
              label: "Export CSV",
              icon: Download,
              href: `/api/sales/export?${filterParams(scoped)}`,
              opens: "file",
            },
          ]}
        />
      </SalesHeading>

      {leads.length || filtered ? (
        <FilterBar
          path={path}
          label={campaign.name}
          filters={filters}
          options={options}
          keep={keep}
          withStage
          everyone={everyone}
          withCampaign={false}
          end={
            <>
              {workedOn ? (
                <p className="text-muted-foreground mr-2 self-center text-[13px] tabular-nums max-sm:hidden">
                  {workedOn}
                </p>
              ) : null}
              <SortBy
                path={path}
                sort={sort}
                onChange={(value) => go(link({ sort: value }), true)}
              />
            </>
          }
        />
      ) : null}

      <WaitArea path={path} fallback={<LeadRowsSkeleton />}>
        {leads.length ? (
          <>
            {screen !== "phone" ? (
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
                    {ready.map((lead, index) => (
                      <LeadRow
                        key={lead.id}
                        lead={lead}
                        index={index}
                        picked={picked.has(lead.id)}
                        starred={stars.has(lead.id)}
                        options={options}
                        {...tools}
                      />
                    ))}
                  </TableBody>
                </Table>
                {rest(60)}
              </div>
            ) : null}

            {screen !== "desk" ? (
              <div className="md:hidden">
                <ul className="divide-border divide-y">
                  {ready.map((lead, index) => (
                    <LeadItem
                      key={lead.id}
                      lead={lead}
                      index={index}
                      picked={picked.has(lead.id)}
                      starred={stars.has(lead.id)}
                      options={options}
                      {...tools}
                    />
                  ))}
                </ul>
                {rest(100)}
              </div>
            ) : null}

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
                    onChange={showSize}
                    options={PAGE_SIZES.map((value) => ({
                      value: String(value),
                      label: `${value} per page`,
                    }))}
                  />
                </div>
                <PageTurn page={page} pages={pages} onTurn={toPage} />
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

      <div
        role="status"
        className={cn(
          "bg-card animate-in fade-in-0 slide-in-from-bottom-2 sticky bottom-4 z-20 mx-auto mt-6 w-fit max-w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border py-2 pr-2 pl-4 text-sm shadow-[0_12px_32px_-8px_rgba(23,32,27,0.28)] duration-200",
          picked.size ? "flex" : "hidden",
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
        <span className="ml-auto flex flex-wrap items-center gap-1.5">
          {QUICK_STAGES.map((stage) => (
            <Button
              key={stage}
              type="button"
              variant="outline"
              size="lg"
              disabled={pending}
              onClick={() => run({ kind: "stage", value: stage, fields: {} })}
            >
              {STAGE_LABEL[stage]}
            </Button>
          ))}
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
          canAdd={canImport}
          canGive={everyone}
          pending={pending}
          onCancel={() => setChanging(false)}
          onSave={(changes) =>
            run({ kind: "many", changes }, () => setChanging(false))
          }
        />
      </FormDialog>
    </div>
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

// The three updates done every day, in one click.
const QUICK_STAGES = ["connected", "messaged", "replied"] as const;

// The owner comes last: after that the lead can be someone else's.
const CHANGES = {
  stage: "Stage",
  profile: "Our LinkedIn profile",
  temperature: "Temperature",
  star: "Star",
  campaign: "Campaign",
  owner: "Owner",
} as const;

type Kind = keyof typeof CHANGES;

function BulkForm({
  options,
  canAdd,
  canGive,
  pending,
  onCancel,
  onSave,
}: {
  options: SalesOptions;
  canAdd: boolean;
  canGive: boolean;
  pending: boolean;
  onCancel: () => void;
  onSave: (changes: LeadChange[]) => void;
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
    owner: canGive
      ? options.team.map(({ id, name }) => ({ value: id, label: name }))
      : [],
  };
  const kinds = (Object.keys(CHANGES) as Kind[]).filter(
    (kind) => choices[kind].length || (kind === "profile" && canAdd),
  );
  const [values, setValues] = useState<Partial<Record<Kind, string>>>({});
  const set = (kind: Kind) => (value: string) =>
    setValues((before) => ({ ...before, [kind]: value }));

  return (
    <form
      className="space-y-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(
          kinds.flatMap((kind): LeadChange[] => {
            const value = values[kind];
            if (!value) return [];
            return kind === "stage"
              ? [{ kind, value, fields: {} }]
              : [{ kind, value }];
          }),
        );
      }}
    >
      <div className="grid gap-3.5 sm:grid-cols-2">
        {kinds.map((kind) => {
          const adds = kind === "profile" && canAdd;
          return (
            <FormField
              key={kind}
              label={CHANGES[kind]}
              className={
                adds || (kind === "stage" && canAdd)
                  ? "sm:col-span-2"
                  : undefined
              }
            >
              {adds ? (
                <ProfilePicker
                  profiles={options.profiles}
                  value={values.profile ?? ""}
                  onChange={set(kind)}
                />
              ) : (
                <Choose
                  label={CHANGES[kind]}
                  value={values[kind] ?? ""}
                  onChange={set(kind)}
                  options={[
                    { value: "", label: "No change" },
                    ...choices[kind],
                  ]}
                />
              )}
            </FormField>
          );
        })}
      </div>
      <FormEnd
        pending={pending}
        disabled={!kinds.some((kind) => values[kind])}
        label="Change"
        problem={null}
        onCancel={onCancel}
      />
    </form>
  );
}
