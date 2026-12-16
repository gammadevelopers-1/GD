"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ChevronRight,
  Megaphone,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";

import {
  archiveSetup,
  deleteCampaign,
  saveCampaign,
} from "@/app/(admin)/sales/actions";
import { EmptyState } from "@/components/admin/empty-state";
import { Modal } from "@/components/admin/projects/modal";
import { ProfileBadge, SalesHeading } from "@/components/admin/sales/parts";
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
  DropdownMenuSeparator,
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
          description="Make one for each list you work, like Car rentals UAE, then import its CSV."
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
        title={editing === "new" ? "New campaign" : "Rename campaign"}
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
              {["Campaign", "LinkedIn profiles"].map((head) => (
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
                <Profiles row={row} className="mt-2" />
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
      <TableCell className="max-w-80 pl-4">
        <Profiles row={row} />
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

function Profiles({
  row,
  className,
}: {
  row: CampaignRow;
  className?: string;
}) {
  const profiles = row.profiles ?? [];
  if (!profiles.length)
    return (
      <span className={cn("block text-[12.5px] text-black/35", className)}>
        {row.leads ? "No profile" : "Import a CSV"}
      </span>
    );
  const shown = profiles.slice(0, 3);
  const more = profiles.length - shown.length;
  return (
    <span className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {shown.map((item) => (
        <ProfileBadge
          key={item.id}
          name={item.name}
          color={item.color}
          count={item.leads}
        />
      ))}
      {more ? (
        <span
          className="text-[12px] text-black/45 tabular-nums"
          title={profiles
            .slice(3)
            .map((item) => `${item.name} (${item.leads})`)
            .join(", ")}
        >
          +{more}
        </span>
      ) : null}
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
  const [deleting, setDeleting] = useState(false);
  const name = row.name || "Untitled campaign";
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="admin-icon"
            size="none"
            disabled={pending}
            aria-label={`More for ${name}`}
            className="relative z-10"
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem onSelect={() => onEdit(row)}>
            <Pencil className="size-3.5" />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() =>
              save(() => archiveSetup("campaign", row.id, !row.archived), {
                notice: row.archived
                  ? "Campaign restored"
                  : "Campaign archived",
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
          {row.archived ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => setDeleting(true)}
              >
                <Trash2 className="size-3.5" />
                Delete forever
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <Modal
        open={deleting}
        onClose={() => setDeleting(false)}
        title={`Delete ${name} forever?`}
      >
        <p className="text-[13px] leading-6 text-black/70">
          {row.leads
            ? `The campaign and its ${row.leads.toLocaleString("en-US")} ${row.leads === 1 ? "lead" : "leads"} are deleted, with their meetings, notes and files. This cannot be undone.`
            : "The campaign is deleted. This cannot be undone."}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button
            type="button"
            variant="admin-ghost"
            size="admin-lg"
            onClick={() => setDeleting(false)}
            className="text-[13px]! font-medium!"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="admin-danger"
            size="admin-lg"
            disabled={pending}
            onClick={() =>
              save(() => deleteCampaign(row.id), {
                notice: "Campaign deleted",
                loud: true,
                done: () => setDeleting(false),
              })
            }
            className="text-[13px]! font-semibold!"
          >
            <Trash2 className="size-3.5" />
            Delete forever
          </Button>
        </div>
      </Modal>
    </>
  );
}

function CampaignForm({
  campaign,
  onDone,
}: {
  campaign: CampaignRow | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(campaign?.name ?? "");
  const { pending, problem, save } = useSave();

  return (
    <form
      className="space-y-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        save(() => saveCampaign(campaign?.id ?? null, { name }), {
          notice: campaign ? "Campaign renamed" : "Campaign created",
          done: (id) => {
            onDone();
            if (!campaign) router.push(`/sales/campaigns/${id}`);
          },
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
      <FormEnd
        pending={pending}
        label={campaign ? "Save" : "Create campaign"}
        problem={problem?.message}
        onCancel={onDone}
      />
    </form>
  );
}
