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
import {
  ProfileBadge,
  SalesHeading,
  Blank,
  RING,
} from "@/components/admin/sales/parts";
import { FormEnd } from "@/components/admin/sales/person-form";
import { useSave } from "@/components/admin/sales/use-save";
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
import {
  FormDialog,
  FormField,
  ConfirmDialog,
} from "@/components/admin/sales/controls";
import { Card, CardContent } from "@/components/ui/card";
import { TONE_INK } from "@/lib/admin-ui";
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
    <Button type="button" size="lg" onClick={() => setEditing("new")}>
      <Plus data-icon="inline-start" />
      New campaign
    </Button>
  ) : null;

  return (
    <div className="mx-auto max-w-[1400px]">
      <SalesHeading
        title="Campaigns"
        note={
          active.length ? (
            <span className="text-muted-foreground text-sm tabular-nums">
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
        <Blank
          icon={Megaphone}
          title="No campaigns yet"
          text="Make one for each list you work, like Car rentals UAE, then import its CSV."
          action={create}
        />
      )}

      {archived.length ? (
        <Collapsible className="mt-6">
          <CollapsibleTrigger asChild>
            <Button type="button" variant="ghost" size="lg" className="group">
              <ChevronRight className="size-3.5 transition-transform duration-150 group-data-[state=open]:rotate-90" />
              Archived
              <span className="text-muted-foreground tabular-nums">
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

      <FormDialog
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
      </FormDialog>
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
      <Card className="hidden py-0 md:flex">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {["Campaign", "LinkedIn profiles"].map((head) => (
                <TableHead key={head} className="pl-4 first:pl-5">
                  {head}
                </TableHead>
              ))}
              <TableHead className="text-right">Leads</TableHead>
              <TableHead className="w-72 pl-8">Contacted</TableHead>
              <TableHead className="text-right">Replied</TableHead>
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
      </Card>

      <ul className="space-y-2 md:hidden">
        {rows.map((row) => (
          <li key={row.id}>
            <Card size="sm" className="relative">
              <CardContent>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <CampaignLink row={row} />
                    <Profiles row={row} className="mt-2" />
                  </div>
                  {canEdit ? <RowMenu row={row} onEdit={onEdit} /> : null}
                </div>
                <div className="text-muted-foreground mt-3.5 flex items-end justify-between gap-4 text-xs tabular-nums">
                  <span>
                    <span className="text-foreground font-semibold">
                      {row.leads}
                    </span>{" "}
                    leads
                  </span>
                  <span>
                    <span className="text-foreground font-semibold">
                      {row.replied ?? 0}
                    </span>{" "}
                    replied
                  </span>
                </div>
                <Reach row={row} className="mt-2" />
              </CardContent>
            </Card>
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
    <TableRow className="relative">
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
          <span className="text-muted-foreground ml-1.5 text-xs">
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
        "block truncate rounded text-sm font-semibold tracking-[-0.01em] after:absolute after:inset-0 hover:underline hover:underline-offset-4",
        RING,
        !row.name && "text-muted-foreground",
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
      <span className={cn("text-muted-foreground block text-sm", className)}>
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
          className="text-muted-foreground text-xs tabular-nums"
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
      <span className={cn("text-muted-foreground block text-xs", className)}>
        No leads yet
      </span>
    );
  const done = contacted >= row.leads;
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <Progress
        value={(contacted / row.leads) * 100}
        aria-label={`${contacted} of ${row.leads} contacted`}
        className="flex-1"
      />
      <span
        className={cn(
          "w-24 shrink-0 text-xs whitespace-nowrap tabular-nums",
          done ? cn("font-semibold", TONE_INK.ok) : "text-muted-foreground",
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
            variant="ghost"
            size="icon-sm"
            disabled={pending}
            aria-label={`More for ${name}`}
            className="relative z-10"
          >
            <MoreHorizontal />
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
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        question={`Delete ${name} forever?`}
        note={
          row.leads
            ? row.leads === 1
              ? "Its 1 lead goes too."
              : `Its ${row.leads.toLocaleString("en-US")} leads go too.`
            : undefined
        }
        confirm="Delete forever"
        pending={pending}
        onConfirm={() =>
          save(() => deleteCampaign(row.id), {
            notice: "Campaign deleted",
            loud: true,
            done: () => setDeleting(false),
          })
        }
      />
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
      <FormField label="Campaign name" htmlFor="campaign-name">
        <Input
          id="campaign-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Car rentals UAE"
          maxLength={120}
          autoFocus
          className="h-9"
        />
      </FormField>
      <FormEnd
        pending={pending}
        label={campaign ? "Save" : "Create campaign"}
        problem={problem?.message}
        onCancel={onDone}
      />
    </form>
  );
}
