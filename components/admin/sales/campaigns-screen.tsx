"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ChevronRight,
  Megaphone,
  MoreHorizontal,
  Pencil,
  Plus,
} from "lucide-react";

import { archiveSetup, saveCampaign } from "@/app/(admin)/sales/actions";
import { EmptyState } from "@/components/admin/empty-state";
import { Modal } from "@/components/admin/projects/modal";
import { SalesHeading } from "@/components/admin/sales/parts";
import { FormEnd } from "@/components/admin/sales/person-form";
import { useSave } from "@/components/admin/sales/use-save";
import { Field } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FOCUS_RING, PANEL, TONE_INK } from "@/lib/admin-ui";
import type { CampaignRow } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

type Edit = (row: CampaignRow) => void;

export function CampaignsScreen({
  campaigns,
  canEdit,
}: {
  campaigns: CampaignRow[];
  canEdit: boolean;
}) {
  const [editing, setEditing] = useState<CampaignRow | "new" | null>(null);
  const active = campaigns.filter((item) => !item.archived);
  const archived = campaigns.filter((item) => item.archived);
  const create = canEdit ? (
    <Button
      type="button"
      variant="admin-cta"
      size="admin-lg"
      data-button-fill
      onClick={() => setEditing("new")}
      className="text-[13px]! font-semibold!"
    >
      <Plus className="size-4" />
      <span className="button-fill-fx__label">New campaign</span>
    </Button>
  ) : null;

  return (
    <div className="mx-auto max-w-[1400px]">
      <SalesHeading
        title="Campaigns"
        note={
          active.length ? (
            <span className="text-[13px] text-black/55 tabular-nums">
              {active.length}
            </span>
          ) : null
        }
      >
        {active.length ? create : null}
      </SalesHeading>

      {active.length ? (
        <CampaignList rows={active} canEdit={canEdit} onEdit={setEditing} />
      ) : (
        <EmptyState
          icon={Megaphone}
          title="No campaigns yet"
          description="Make one for each list you work, like Car rentals UAE on Ghulam's profile."
          action={create}
        />
      )}

      {archived.length ? (
        <Collapsible className="mt-6">
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="admin-ghost"
              size="admin"
              className="group text-[13px]! font-medium!"
            >
              <ChevronRight className="size-3.5 transition-transform duration-150 group-data-[state=open]:rotate-90" />
              Archived
              <span className="text-black/40 tabular-nums">
                {archived.length}
              </span>
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-2 opacity-75">
            <CampaignList
              rows={archived}
              canEdit={canEdit}
              onEdit={setEditing}
            />
          </CollapsibleContent>
        </Collapsible>
      ) : null}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing === "new" ? "New campaign" : "Edit campaign"}
      >
        {editing ? (
          <CampaignForm
            campaign={editing === "new" ? null : editing}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </Modal>
    </div>
  );
}

function CampaignList({
  rows,
  canEdit,
  onEdit,
}: {
  rows: CampaignRow[];
  canEdit: boolean;
  onEdit: Edit;
}) {
  return (
    <>
      <div className={cn(PANEL, "hidden overflow-hidden md:block")}>
        <Table className="text-[13px]">
          <TableHeader>
            <TableRow className="border-black/[0.07] hover:bg-transparent">
              {["Campaign", "LinkedIn profile"].map((head) => (
                <TableHead
                  key={head}
                  className="pl-4 text-[12px] font-medium text-black/55 first:pl-5"
                >
                  {head}
                </TableHead>
              ))}
              <TableHead className="text-right text-[12px] font-medium text-black/55">
                Leads
              </TableHead>
              <TableHead className="w-72 pl-8 text-[12px] font-medium text-black/55">
                Contacted
              </TableHead>
              <TableHead className="text-right text-[12px] font-medium text-black/55">
                Replied
              </TableHead>
              <TableHead className="w-14" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <CampaignLine
                key={row.id}
                row={row}
                canEdit={canEdit}
                onEdit={onEdit}
              />
            ))}
          </TableBody>
        </Table>
      </div>

      <ul className="space-y-2 md:hidden">
        {rows.map((row) => (
          <li key={row.id} className={cn(PANEL, "relative p-4")}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <CampaignLink row={row} />
                <Profile name={row.profileName} className="mt-1.5" />
              </div>
              {canEdit ? <RowMenu row={row} onEdit={onEdit} /> : null}
            </div>
            <div className="mt-3.5 flex items-end justify-between gap-4 text-[12px] text-black/55 tabular-nums">
              <span>
                <span className="font-semibold text-black">{row.leads}</span>{" "}
                leads
              </span>
              <span>
                <span className="font-semibold text-black">
                  {row.replied ?? 0}
                </span>{" "}
                replied
              </span>
            </div>
            <Reach row={row} className="mt-2" />
          </li>
        ))}
      </ul>
    </>
  );
}

function CampaignLine({
  row,
  canEdit,
  onEdit,
}: {
  row: CampaignRow;
  canEdit: boolean;
  onEdit: Edit;
}) {
  const replied = row.replied ?? 0;
  const contacted = row.contacted ?? 0;
  return (
    <TableRow className="relative border-black/[0.06] hover:bg-white/70">
      <TableCell className="max-w-80 py-3.5 pl-5">
        <CampaignLink row={row} />
      </TableCell>
      <TableCell className="pl-4">
        <Profile name={row.profileName} />
      </TableCell>
      <TableCell className="text-right font-semibold tabular-nums">
        {row.leads.toLocaleString("en-US")}
      </TableCell>
      <TableCell className="pl-8">
        <Reach row={row} />
      </TableCell>
      <TableCell className="text-right tabular-nums">
        <span className="font-semibold">{replied}</span>
        {contacted ? (
          <span className="ml-1.5 text-[12px] text-black/45">
            {Math.round((replied / contacted) * 100)}%
          </span>
        ) : null}
      </TableCell>
      <TableCell className="pr-3 text-right">
        {canEdit ? <RowMenu row={row} onEdit={onEdit} /> : null}
      </TableCell>
    </TableRow>
  );
}

function CampaignLink({ row }: { row: CampaignRow }) {
  return (
    <Link
      href={`/sales/campaigns/${row.id}`}
      className={cn(
        "block truncate rounded text-[13.5px] font-semibold tracking-[-0.01em] after:absolute after:inset-0 hover:underline hover:underline-offset-4",
        FOCUS_RING,
        !row.name && "text-black/45",
      )}
    >
      {row.name || "Untitled campaign"}
    </Link>
  );
}

function Profile({ name, className }: { name: string; className?: string }) {
  if (!name)
    return (
      <span className={cn("block text-[12.5px] text-black/35", className)}>
        Not set
      </span>
    );
  return (
    <span
      className={cn(
        "flex min-w-0 items-center gap-2 text-[12.5px] text-black/70",
        className,
      )}
    >
      <span
        aria-hidden
        className="grid size-5 shrink-0 place-items-center rounded-full bg-black/[0.07] text-[10px] font-semibold text-black/60 uppercase"
      >
        {name.trim().charAt(0)}
      </span>
      <span className="truncate">{name}</span>
    </span>
  );
}

function Reach({ row, className }: { row: CampaignRow; className?: string }) {
  const contacted = row.contacted ?? 0;
  if (!row.leads)
    return (
      <span className={cn("block text-[12px] text-black/35", className)}>
        No leads yet
      </span>
    );
  const done = contacted >= row.leads;
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <Progress
        value={(contacted / row.leads) * 100}
        aria-label={`${contacted} of ${row.leads} contacted`}
        className="h-1.5 flex-1 bg-black/[0.07]"
        indicatorClassName="bg-gd-green-edge rounded-full"
      />
      <span
        className={cn(
          "w-24 shrink-0 text-[12px] whitespace-nowrap tabular-nums",
          done ? cn("font-semibold", TONE_INK.ok) : "text-black/55",
        )}
      >
        {done ? "All contacted" : `${contacted} of ${row.leads}`}
      </span>
    </div>
  );
}

function RowMenu({ row, onEdit }: { row: CampaignRow; onEdit: Edit }) {
  const { pending, save } = useSave();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="admin-icon"
          size="none"
          disabled={pending}
          aria-label={`More for ${row.name || "Untitled campaign"}`}
          className="relative z-10"
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        <DropdownMenuItem onSelect={() => onEdit(row)}>
          <Pencil className="size-3.5" />
          Edit
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() =>
            save(() => archiveSetup("campaign", row.id, !row.archived), {
              notice: row.archived ? "Campaign restored" : "Campaign archived",
              loud: true,
            })
          }
        >
          {row.archived ? (
            <ArchiveRestore className="size-3.5" />
          ) : (
            <Archive className="size-3.5" />
          )}
          {row.archived ? "Restore" : "Archive"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function CampaignForm({
  campaign,
  onDone,
}: {
  campaign: CampaignRow | null;
  onDone: () => void;
}) {
  const [name, setName] = useState(campaign?.name ?? "");
  const [profileName, setProfileName] = useState(campaign?.profileName ?? "");
  const { pending, problem, save } = useSave();

  return (
    <form
      className="space-y-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        save(() => saveCampaign(campaign?.id ?? null, { name, profileName }), {
          notice: campaign ? "Campaign saved" : "Campaign created",
          done: onDone,
        });
      }}
    >
      <Field label="Campaign name" htmlFor="campaign-name">
        <Input
          id="campaign-name"
          variant="admin"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Car rentals UAE"
          maxLength={120}
          autoFocus
          className="h-10 text-[13px]"
        />
      </Field>
      <Field label="LinkedIn profile" htmlFor="campaign-profile">
        <Input
          id="campaign-profile"
          variant="admin"
          value={profileName}
          onChange={(event) => setProfileName(event.target.value)}
          placeholder="Ghulam"
          maxLength={120}
          className="h-10 text-[13px]"
        />
      </Field>
      <FormEnd
        pending={pending}
        label={campaign ? "Save" : "Create campaign"}
        problem={problem?.message}
        onCancel={onDone}
      />
    </form>
  );
}
