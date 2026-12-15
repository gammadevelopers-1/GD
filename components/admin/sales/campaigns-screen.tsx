"use client";

import Link from "next/link";
import { useState } from "react";

import { archiveSetup, saveCampaign } from "@/app/(admin)/sales/actions";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { CampaignRow } from "@/lib/sales/types";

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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Campaigns</h1>
        {canEdit ? (
          <Button onClick={() => setEditing("new")}>New campaign</Button>
        ) : null}
      </div>

      <CampaignTable
        rows={active}
        canEdit={canEdit}
        onEdit={setEditing}
        empty="No campaigns yet."
      />

      {archived.length ? (
        <div className="space-y-2">
          <h2 className="text-lg font-semibold">Archived</h2>
          <CampaignTable
            rows={archived}
            canEdit={canEdit}
            onEdit={setEditing}
            empty=""
          />
        </div>
      ) : null}

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing === "new" ? "New campaign" : "Edit campaign"}
            </DialogTitle>
          </DialogHeader>
          {editing ? (
            <CampaignForm
              campaign={editing === "new" ? null : editing}
              onDone={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CampaignTable({
  rows,
  canEdit,
  onEdit,
  empty,
}: {
  rows: CampaignRow[];
  canEdit: boolean;
  onEdit: (row: CampaignRow) => void;
  empty: string;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Campaign</TableHead>
          <TableHead>LinkedIn profile</TableHead>
          <TableHead>Leads</TableHead>
          {canEdit ? <TableHead /> : null}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.length ? (
          rows.map((row) => (
            <CampaignLine
              key={row.id}
              row={row}
              canEdit={canEdit}
              onEdit={onEdit}
            />
          ))
        ) : (
          <TableRow>
            <TableCell colSpan={canEdit ? 4 : 3}>{empty}</TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}

function CampaignLine({
  row,
  canEdit,
  onEdit,
}: {
  row: CampaignRow;
  canEdit: boolean;
  onEdit: (row: CampaignRow) => void;
}) {
  const { pending, save } = useSave();
  return (
    <TableRow>
      <TableCell>
        <Link
          href={`/sales/leads?campaign=${row.id}`}
          className="underline underline-offset-4"
        >
          {row.name || "Untitled campaign"}
        </Link>
      </TableCell>
      <TableCell>{row.profileName}</TableCell>
      <TableCell>{row.leads}</TableCell>
      {canEdit ? (
        <TableCell className="space-x-2 text-right">
          <Button variant="outline" size="sm" onClick={() => onEdit(row)}>
            Edit
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() =>
              save(() => archiveSetup("campaign", row.id, !row.archived), {
                notice: row.archived
                  ? "Campaign restored"
                  : "Campaign archived",
                loud: true,
              })
            }
          >
            {row.archived ? "Restore" : "Archive"}
          </Button>
        </TableCell>
      ) : null}
    </TableRow>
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
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save(() => saveCampaign(campaign?.id ?? null, { name, profileName }), {
          notice: "Campaign saved",
          done: onDone,
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="campaign-name">Campaign name</Label>
        <Input
          id="campaign-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Car rentals UAE"
          maxLength={120}
          autoFocus
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="campaign-profile">LinkedIn profile</Label>
        <Input
          id="campaign-profile"
          value={profileName}
          onChange={(event) => setProfileName(event.target.value)}
          placeholder="Ghulam"
          maxLength={120}
        />
      </div>
      {problem ? (
        <p className="text-sm text-red-700">{problem.message}</p>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}
