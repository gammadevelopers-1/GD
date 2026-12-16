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
  Loader2,
  Download,
  ExternalLink,
  FileUp,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import {
  changeLeads,
  leadIds,
  type BulkChange,
} from "@/app/(admin)/sales/actions";
import { EmptyState } from "@/components/admin/empty-state";
import { CsvDrop, holdFile } from "@/components/admin/sales/csv-drop";
import { ConfirmAction, Modal } from "@/components/admin/projects/modal";
import { FilterBar } from "@/components/admin/sales/filter-bar";
import { Crumbs, SalesHeading } from "@/components/admin/sales/parts";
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
import { Pill } from "@/components/super-admin/parts";
import { FormEnd, PersonForm } from "@/components/admin/sales/person-form";
import { useSave } from "@/components/admin/sales/use-save";
import { FormSelect } from "@/components/common/form-select";
import { Field } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FOCUS_RING, PANEL } from "@/lib/admin-ui";
import { dayKey } from "@/lib/booking/schedule";
import {
  filterParams,
  LEAD_SORTS,
  PAGE_SIZE,
  PAGE_SIZES,
  type LeadFilters,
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

type Sweep = {
  start: number;
  anchor: number;
  cursor: number;
  on: boolean;
  base: ReadonlySet<string> | null;
};

const CHECK =
  "data-[state=checked]:border-gd-green-edge data-[state=checked]:bg-gd-green-edge border-black/25 bg-white data-[state=checked]:text-white!";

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
  const quick: Quick = (work, notice) => saveOne(work, { notice, loud: true });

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

  const path = `/sales/campaigns/${campaign.id}`;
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
    <div className="mx-auto max-w-[1400px]">
      <Crumbs
        items={[
          { label: "Campaigns", href: "/sales/campaigns" },
          { label: campaign.name || "Untitled campaign" },
        ]}
      />
      <SalesHeading
        title={campaign.name || "Untitled campaign"}
        note={
          <>
            <span className="text-[13px] text-black/55 tabular-nums">
              {total.toLocaleString("en-US")} {total === 1 ? "lead" : "leads"}
            </span>
            {dormant ? (
              <Link
                href={link({ stage: "dormant" })}
                className={cn(
                  "rounded text-[13px] text-black/55 tabular-nums underline underline-offset-4 hover:text-black",
                  FOCUS_RING,
                )}
              >
                {dormant.toLocaleString("en-US")} dormant
              </Link>
            ) : null}
            {campaign.archived ? <Pill tone="warning">Archived</Pill> : null}
          </>
        }
      >
        <Button
          asChild
          variant="admin-secondary"
          size="admin"
          className="text-[13px]"
        >
          <a href={`/api/sales/export?${filterParams(scoped)}`} download>
            <Download className="size-3.5" />
            Export CSV
          </a>
        </Button>
        {canImport ? (
          <Button
            asChild
            variant="admin-secondary"
            size="admin"
            className="text-[13px]"
          >
            <Link href={`/sales/import?campaign=${campaign.id}`}>
              <FileUp className="size-3.5" />
              Import CSV
            </Link>
          </Button>
        ) : null}
        <Button
          type="button"
          variant="admin-cta"
          size="admin-lg"
          data-button-fill
          onClick={() => setAdding(true)}
          className="text-[13px]! font-semibold!"
        >
          <Plus className="size-4" />
          <span className="button-fill-fx__label">Add person</span>
        </Button>
      </SalesHeading>

      <FilterBar
        path={path}
        filters={filters}
        options={options}
        keep={keep}
        withStage
        withCampaign={false}
        end={
          <>
            <FormSelect
              ariaLabel="Sort"
              value={sort}
              onValueChange={(value) => router.replace(link({ sort: value }))}
              triggerClassName="h-9! w-full gap-1.5 rounded-full border-black/10 bg-white px-3.5 text-[12.5px]! text-black/65 sm:w-auto"
              options={Object.entries(LEAD_SORTS).map(([value, label]) => ({
                value,
                label,
              }))}
            />
            <FormSelect
              ariaLabel="Leads per page"
              value={String(size)}
              onValueChange={(value) => router.replace(link({ size: value }))}
              triggerClassName="h-9! w-full gap-1.5 rounded-full border-black/10 bg-white px-3.5 text-[12.5px]! text-black/65 sm:w-auto"
              options={PAGE_SIZES.map((value) => ({
                value: String(value),
                label: `${value} per page`,
              }))}
            />
          </>
        }
      />

      {picked.size ? (
        <div
          role="status"
          className={cn(
            "bg-gd-panel-dark sticky top-16 z-10 mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-4 py-2.5 text-[13px] text-white",
            (pending || selecting) && "opacity-70",
          )}
        >
          <span className="font-semibold tabular-nums">
            {picked.size.toLocaleString("en-US")} selected
          </span>
          {selecting ? (
            <span className="flex items-center gap-1.5 text-[12.5px] text-white/70">
              <Loader2 className="size-3.5 animate-spin" />
              Picking
            </span>
          ) : all && picked.size < Math.min(total, MAX_PICK) ? (
            <Button
              type="button"
              variant="bare"
              size="none"
              disabled={pending}
              onClick={() => grab(0, total, true)}
              className="focus-visible:ring-brand/45 text-[12.5px]! text-white/80 underline underline-offset-4 hover:text-white focus-visible:ring-2"
            >
              Select all {Math.min(total, MAX_PICK).toLocaleString("en-US")}
            </Button>
          ) : (
            <span className="hidden text-[12px] text-white/55 sm:inline">
              Shift + click, or Shift + arrow keys, picks many at once
            </span>
          )}
          <span className="ml-auto flex items-center gap-2">
            <Button
              type="button"
              variant="admin-secondary"
              size="admin-sm"
              disabled={pending}
              onClick={() => setChanging(true)}
              className="text-xs! font-medium!"
            >
              Change
            </Button>
            {canRemove ? (
              <ConfirmAction
                label={
                  <>
                    <Trash2 className="size-3.5" />
                    Remove
                  </>
                }
                confirmLabel="Remove"
                question={`Remove ${picked.size === 1 ? "this lead" : `these ${picked.size} leads`} from Sales? Importing the same LinkedIn profile later brings a lead back.`}
                pending={pending}
                className="focus-visible:ring-brand/45 h-8 gap-1.5 rounded-lg px-2.5 text-xs! font-medium! text-white/80 hover:bg-white/10 hover:text-white focus-visible:ring-2"
                onConfirm={() => run({ kind: "remove" })}
              />
            ) : null}
            <Button
              type="button"
              variant="bare"
              size="none"
              aria-label="Clear selection"
              onClick={none}
              className="focus-visible:ring-brand/45 size-8 rounded-lg text-white/70 hover:bg-white/10 hover:text-white focus-visible:ring-2"
            >
              <X className="size-4" />
            </Button>
          </span>
        </div>
      ) : null}

      {leads.length ? (
        <>
          <div
            onKeyDown={(event) => {
              onKeys(event);
              starPick.onKeyDown(event);
            }}
            className={cn(PANEL, "hidden overflow-hidden md:block")}
          >
            <Table className="text-[13px]">
              <TableHeader>
                <TableRow className="border-black/[0.07] hover:bg-transparent">
                  <TableHead className="w-11 pl-4">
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
                      className={CHECK}
                    />
                  </TableHead>
                  <TableHead className="w-9 px-0">
                    <span className="sr-only">Star</span>
                  </TableHead>
                  {[
                    "Name",
                    "Stage",
                    "Meeting",
                    "Temperature",
                    "Profile",
                    "Added",
                  ].map((head) => (
                    <TableHead
                      key={head}
                      className="text-[12px] font-medium text-black/55"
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
                    className="data-[state=selected]:bg-gd-green/[0.06] border-black/[0.06] hover:bg-white/70"
                  >
                    <TableCell className="pl-4">
                      <Checkbox
                        checked={picked.has(lead.id)}
                        aria-label={`Select ${lead.fullName}`}
                        ref={(box) => {
                          boxes.current[index] = box;
                        }}
                        {...rowPick(index)}
                        className={CHECK}
                      />
                    </TableCell>
                    <TableCell className="w-9 px-0">
                      <StarButton
                        on={stars.has(lead.id)}
                        name={lead.fullName || "this lead"}
                        {...starProps(index, true)}
                      />
                    </TableCell>
                    <TableCell className="max-w-72 py-2.5">
                      <PersonLink lead={lead} />
                    </TableCell>
                    <TableCell>
                      <StageCell
                        lead={lead}
                        today={options.today}
                        quick={quick}
                        onMove={move}
                      />
                    </TableCell>
                    <TableCell>
                      <MeetingCell
                        lead={lead}
                        timezone={options.settings.timezone}
                      />
                    </TableCell>
                    <TableCell>
                      <TemperatureCell lead={lead} quick={quick} />
                    </TableCell>
                    <TableCell className="max-w-44">
                      <ProfileCell
                        lead={lead}
                        options={options}
                        quick={quick}
                      />
                    </TableCell>
                    <TableCell className="text-black/55 tabular-nums">
                      {shortDay(
                        dayKey(lead.createdAt, options.settings.timezone),
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <ul className="space-y-2 md:hidden">
            {leads.map((lead, index) => (
              <li key={lead.id} className={cn(PANEL, "flex gap-3 p-3.5")}>
                <Checkbox
                  checked={picked.has(lead.id)}
                  aria-label={`Select ${lead.fullName}`}
                  {...rowPick(index)}
                  className={cn(CHECK, "mt-0.5")}
                />
                <div className="min-w-0 flex-1">
                  <PersonLink lead={lead} />
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 pl-1.5">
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

          {pages > 1 ? (
            <nav
              aria-label="Pages"
              className="mt-4 flex items-center justify-between gap-3 text-[12.5px] text-black/60 tabular-nums"
            >
              <span>
                Page {page} of {pages}
              </span>
              <span className="flex gap-2">
                {page > 1 ? (
                  <Button
                    asChild
                    variant="admin-secondary"
                    size="admin"
                    className="text-[13px]"
                  >
                    <Link href={link({ page: String(page - 1) })}>
                      <ChevronLeft className="size-4" />
                      Back
                    </Link>
                  </Button>
                ) : null}
                {page < pages ? (
                  <Button
                    asChild
                    variant="admin-secondary"
                    size="admin"
                    className="text-[13px]"
                  >
                    <Link href={link({ page: String(page + 1) })}>
                      Next
                      <ChevronRight className="size-4" />
                    </Link>
                  </Button>
                ) : null}
              </span>
            </nav>
          ) : null}
        </>
      ) : !filtered && canImport ? (
        <CsvDrop
          label="Drop a CSV to import leads"
          hint="Or click to pick a file"
          className="min-h-64"
          onFile={(file) => {
            holdFile(file);
            router.push(`/sales/import?campaign=${campaign.id}`);
          }}
        />
      ) : (
        <EmptyState
          icon={Contact}
          title={filtered ? "No leads match" : "No leads in this campaign yet"}
          description={
            filtered ? "Change or clear the filters." : "Add one person."
          }
        />
      )}

      {dialog}
      <Modal
        open={adding}
        onClose={() => setAdding(false)}
        title="Add person"
        size="lg"
      >
        <PersonForm
          person={null}
          start={{ campaignId: campaign.id }}
          options={options}
          onDone={(id) => router.push(`/sales/people/${id}`)}
          onCancel={() => setAdding(false)}
        />
      </Modal>
      <Modal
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
      </Modal>
    </div>
  );
}

function PersonLink({ lead }: { lead: Person }) {
  const profile = cleanLinkedin(lead.linkedinUrl);
  return (
    <>
      <span className="flex min-w-0 items-center gap-1">
        <Link
          href={`/sales/people/${lead.id}`}
          className="focus-visible:ring-gd-green/40 truncate rounded text-[13px] font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
        >
          {lead.fullName || "No name"}
        </Link>
        {profile ? (
          <Button
            asChild
            variant="admin-icon"
            size="none"
            className="size-6 shrink-0 rounded-md text-black/45 hover:text-black"
          >
            <a
              href={profile}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${lead.fullName || "this lead"} on LinkedIn`}
              title="Open LinkedIn profile"
            >
              <ExternalLink className="size-3.5" />
            </a>
          </Button>
        ) : null}
      </span>
      <span className="block truncate text-[12px] text-black/55">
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
        <Field label="Change">
          <FormSelect
            ariaLabel="Change"
            value={kind}
            onValueChange={(next) => {
              const what = next as keyof typeof CHANGES;
              setKind(what);
              pick(choices[what][0].value);
            }}
            triggerClassName="h-10! w-full rounded-xl bg-white"
            options={kinds.map((item) => ({
              value: item,
              label: CHANGES[item],
            }))}
          />
        </Field>
        <Field label="To">
          <FormSelect
            ariaLabel="To"
            value={value}
            onValueChange={(next) => pick(next)}
            triggerClassName="h-10! w-full rounded-xl bg-white"
            options={choices[kind]}
          />
        </Field>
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
