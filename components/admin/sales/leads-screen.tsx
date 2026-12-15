"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Contact,
  Download,
  UserRound,
  FileUp,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import {
  changeLeads,
  matchingLeads,
  type BulkChange,
} from "@/app/(admin)/sales/actions";
import { EmptyState } from "@/components/admin/empty-state";
import { ConfirmAction, Modal } from "@/components/admin/projects/modal";
import { FilterBar } from "@/components/admin/sales/filter-bar";
import { Crumbs, SalesHeading } from "@/components/admin/sales/parts";
import {
  OwnerCell,
  ProfileCell,
  StageCell,
  StatusCell,
  TemperatureCell,
  type Quick,
} from "@/components/admin/sales/lead-cells";
import { useMoveLead } from "@/components/admin/sales/use-move-lead";
import { Pill } from "@/components/super-admin/parts";
import { FormEnd, PersonForm } from "@/components/admin/sales/person-form";
import {
  firstStageFields,
  StageFields,
} from "@/components/admin/sales/stage-dialog";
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
import { PANEL } from "@/lib/admin-ui";
import { dayKey } from "@/lib/booking/schedule";
import {
  filterParams,
  LEAD_SORTS,
  PAGE_SIZE,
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
import type { CampaignRow, Person, SalesOptions } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const CHECK =
  "data-[state=checked]:border-gd-green-edge data-[state=checked]:bg-gd-green-edge border-black/25 bg-white data-[state=checked]:text-white!";

export function LeadsScreen({
  campaign,
  leads,
  total,
  page,
  sort,
  filters,
  options,
  now,
  canRemove,
  canImport,
}: {
  campaign: CampaignRow;
  leads: Person[];
  total: number;
  page: number;
  sort: LeadSort;
  filters: LeadFilters;
  options: SalesOptions;
  now: number;
  canRemove: boolean;
  canImport: boolean;
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [changing, setChanging] = useState(false);
  const { pending, save } = useSave();
  const { save: saveOne } = useSave();
  const { move, dialog } = useMoveLead(options.today);
  const quick: Quick = (work, notice) => saveOne(work, { notice, loud: true });

  const path = `/sales/campaigns/${campaign.id}`;
  const scoped = { ...filters, campaign: campaign.id };
  const params = filterParams(filters);
  if (sort !== "newest") params.set("sort", sort);
  const link = (change: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(change)) next.set(key, value);
    const text = next.toString();
    return text ? `${path}?${text}` : path;
  };

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const all = leads.length > 0 && leads.every((lead) => picked.has(lead.id));
  const toggle = (id: string) =>
    setPicked((before) => {
      const next = new Set(before);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const none = () => setPicked(new Set());
  const filtered = filterParams(filters).size > 0;

  const run = (change: BulkChange, done?: () => void) =>
    save(() => changeLeads([...picked], change), {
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
    });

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
            {campaign.profileName ? (
              <Pill tone="muted">
                <UserRound className="size-3" />
                {campaign.profileName}
              </Pill>
            ) : null}
            {campaign.archived ? <Pill tone="warning">Archived</Pill> : null}
          </>
        }
      >
        <FormSelect
          ariaLabel="Sort"
          value={sort}
          onValueChange={(value) => router.replace(link({ sort: value }))}
          triggerClassName="h-9! w-auto rounded-xl border-black/10 bg-white px-3 text-[13px]! font-medium!"
          options={Object.entries(LEAD_SORTS).map(([value, label]) => ({
            value,
            label,
          }))}
        />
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
        keep={sort === "newest" ? {} : { sort }}
        withStage
        withCampaign={false}
      />

      {picked.size ? (
        <div
          role="status"
          className={cn(
            "bg-gd-panel-dark sticky top-16 z-10 mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-4 py-2.5 text-[13px] text-white",
            pending && "opacity-70",
          )}
        >
          <span className="font-semibold tabular-nums">
            {picked.size.toLocaleString("en-US")} selected
          </span>
          {all && total > picked.size && picked.size < 1000 ? (
            <Button
              type="button"
              variant="bare"
              size="none"
              disabled={pending}
              onClick={() =>
                save(
                  async () => ({
                    ok: true as const,
                    data: await matchingLeads(scoped),
                  }),
                  { loud: true, done: (ids) => setPicked(new Set(ids)) },
                )
              }
              className="focus-visible:ring-brand/45 text-[12.5px]! text-white/80 underline underline-offset-4 hover:text-white focus-visible:ring-2"
            >
              Select all {Math.min(total, 1000).toLocaleString("en-US")}
            </Button>
          ) : null}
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
          <div className={cn(PANEL, "hidden overflow-hidden md:block")}>
            <Table className="text-[13px]">
              <TableHeader>
                <TableRow className="border-black/[0.07] hover:bg-transparent">
                  <TableHead className="w-11 pl-4">
                    <Checkbox
                      checked={all}
                      aria-label="Select this page"
                      onCheckedChange={() =>
                        setPicked((before) => {
                          const next = new Set(before);
                          for (const lead of leads)
                            if (all) next.delete(lead.id);
                            else next.add(lead.id);
                          return next;
                        })
                      }
                      className={CHECK}
                    />
                  </TableHead>
                  {[
                    "Name",
                    "Stage",
                    "Temperature",
                    "Status",
                    "Profile",
                    "Owner",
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
                {leads.map((lead) => (
                  <TableRow
                    key={lead.id}
                    data-state={picked.has(lead.id) ? "selected" : undefined}
                    className="data-[state=selected]:bg-gd-green/[0.06] border-black/[0.06] hover:bg-white/70"
                  >
                    <TableCell className="pl-4">
                      <Checkbox
                        checked={picked.has(lead.id)}
                        aria-label={`Select ${lead.fullName}`}
                        onCheckedChange={() => toggle(lead.id)}
                        className={CHECK}
                      />
                    </TableCell>
                    <TableCell className="max-w-72 py-2.5">
                      <PersonLink lead={lead} />
                    </TableCell>
                    <TableCell>
                      <StageCell lead={lead} onMove={move} />
                    </TableCell>
                    <TableCell>
                      <TemperatureCell lead={lead} quick={quick} />
                    </TableCell>
                    <TableCell>
                      <StatusCell
                        lead={lead}
                        today={options.today}
                        now={now}
                        quick={quick}
                        onMove={move}
                      />
                    </TableCell>
                    <TableCell className="max-w-44">
                      <ProfileCell
                        lead={lead}
                        options={options}
                        quick={quick}
                      />
                    </TableCell>
                    <TableCell className="max-w-40">
                      <OwnerCell lead={lead} options={options} quick={quick} />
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
            {leads.map((lead) => (
              <li key={lead.id} className={cn(PANEL, "flex gap-3 p-3.5")}>
                <Checkbox
                  checked={picked.has(lead.id)}
                  aria-label={`Select ${lead.fullName}`}
                  onCheckedChange={() => toggle(lead.id)}
                  className={cn(CHECK, "mt-0.5")}
                />
                <div className="min-w-0 flex-1">
                  <PersonLink lead={lead} />
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 pl-1.5">
                    <StageCell lead={lead} onMove={move} />
                    <TemperatureCell lead={lead} quick={quick} />
                    <StatusCell
                      lead={lead}
                      today={options.today}
                      now={now}
                      quick={quick}
                      onMove={move}
                    />
                  </div>
                </div>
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
      ) : (
        <EmptyState
          icon={Contact}
          title={filtered ? "No leads match" : "No leads in this campaign yet"}
          description={
            filtered
              ? "Change or clear the filters."
              : "Import a CSV or add one person."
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
  return (
    <>
      <Link
        href={`/sales/people/${lead.id}`}
        className="focus-visible:ring-gd-green/40 block truncate rounded text-[13px] font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
      >
        {lead.fullName || "No name"}
      </Link>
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
] as const satisfies readonly Stage[];

const CHANGES = {
  stage: "Stage",
  temperature: "Temperature",
  owner: "Owner",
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
    temperature: TEMPERATURES.map((value) => ({
      value,
      label: TEMPERATURE_LABEL[value],
    })),
    owner: options.team.map(({ id, name }) => ({ value: id, label: name })),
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
  const [fields, setFields] = useState(() =>
    firstStageFields("request_sent", options.today),
  );
  const pick = (next: string, what = kind) => {
    setValue(next);
    if (what === "stage")
      setFields(firstStageFields(next as Stage, options.today));
  };

  return (
    <form
      className="space-y-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(kind === "stage" ? { kind, value, fields } : { kind, value });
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
              pick(choices[what][0].value, what);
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
      {kind === "stage" ? (
        <StageFields
          stage={value as Stage}
          value={fields}
          set={(change) => setFields((before) => ({ ...before, ...change }))}
        />
      ) : null}
      <FormEnd
        pending={pending}
        label="Change"
        problem={null}
        onCancel={onCancel}
      />
    </form>
  );
}
