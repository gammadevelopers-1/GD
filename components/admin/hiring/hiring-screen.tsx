"use client";

import { useState } from "react";
import {
  DoorClosed,
  DoorOpen,
  ExternalLink,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
} from "lucide-react";

import { deleteCampaign, setCampaignOpen } from "@/app/(admin)/hiring/actions";
import { CampaignForm } from "@/components/admin/hiring/campaign-form";
import {
  careersLink,
  CopyLink,
  metaLine,
  OpenBadge,
} from "@/components/admin/hiring/parts";
import { HoverLink } from "@/components/admin/link-wait";
import { RowActions } from "@/components/admin/row-actions";
import { ConfirmDialog, FormDialog } from "@/components/admin/sales/controls";
import { Blank, Figure, SalesHeading } from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import type { CampaignRow } from "@/data/hiring";

const ROW =
  "bg-muted hover:bg-secondary relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-4 rounded-2xl px-4 py-5 transition-colors duration-150 @4xl:grid-cols-[minmax(0,2fr)_6.5rem_6.5rem_9.5rem_auto] @4xl:px-5";

export function HiringScreen({
  campaigns,
  origin,
  canEdit,
}: {
  campaigns: CampaignRow[];
  origin: string;
  canEdit: boolean;
}) {
  const [editing, setEditing] = useState<CampaignRow | "new" | null>(null);
  const fresh = campaigns.reduce((sum, row) => sum + row.fresh, 0);
  const create = canEdit ? (
    <Button
      type="button"
      variant="admin-cta"
      size="lg"
      onClick={() => setEditing("new")}
    >
      <Plus data-icon="inline-start" />
      New campaign
    </Button>
  ) : null;

  return (
    <div className="mx-auto max-w-6xl">
      <SalesHeading
        title="Hiring"
        below={
          fresh
            ? `${fresh} new ${fresh === 1 ? "application" : "applications"}`
            : null
        }
      >
        {campaigns.length ? create : null}
      </SalesHeading>

      {campaigns.length ? (
        <ul className="@container space-y-3">
          {campaigns.map((row) => (
            <CampaignItem
              key={row.id}
              row={row}
              origin={origin}
              canEdit={canEdit}
              onEdit={setEditing}
            />
          ))}
        </ul>
      ) : (
        <Blank
          icon={UserPlus}
          title="No hiring campaigns yet"
          text="Make one for each role. It gets a public link where people send their CV, and you hear about every one."
          action={create}
        />
      )}

      <FormDialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing === "new" ? "New hiring campaign" : "Edit campaign"}
        wide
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

function CampaignItem({
  row,
  origin,
  canEdit,
  onEdit,
}: {
  row: CampaignRow;
  origin: string;
  canEdit: boolean;
  onEdit: (row: CampaignRow) => void;
}) {
  const link = careersLink(origin, row.slug);
  const meta = metaLine([row.location, row.workType]);
  return (
    <li className={ROW}>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-w-0 items-center gap-2.5">
          <HoverLink
            href={`/hiring/${row.id}`}
            className="focus-visible:after:ring-gd-green block truncate text-lg leading-6 font-medium tracking-[-0.015em] outline-none! after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2"
          >
            {row.title}
          </HoverLink>
          <OpenBadge open={row.isOpen} />
        </div>
        {meta ? (
          <p className="text-muted-foreground truncate text-[13px] leading-[18px]">
            {meta}
          </p>
        ) : null}
      </div>

      <div className="flex items-center gap-6 @max-4xl:col-span-2 @4xl:contents">
        <Figure value={row.applications} label="Applied" />
        <Figure value={row.fresh} label="New" good={row.fresh > 0} />
        {row.isOpen ? (
          <CopyLink link={link} className="@max-4xl:ml-auto @4xl:w-full" />
        ) : (
          <span className="text-muted-foreground text-[13px] @max-4xl:ml-auto @4xl:text-center">
            Not taking CVs
          </span>
        )}
      </div>

      <div className="@max-4xl:col-start-2 @max-4xl:row-start-1 @max-4xl:self-start">
        <CampaignMenu
          row={row}
          link={link}
          canEdit={canEdit}
          onEdit={() => onEdit(row)}
        />
      </div>
    </li>
  );
}

export function CampaignMenu({
  row,
  link,
  canEdit,
  onEdit,
  onDeleted,
  withEdit = true,
}: {
  row: CampaignRow;
  link: string;
  canEdit: boolean;
  onEdit: () => void;
  onDeleted?: () => void;
  // Off where the page already shows an Edit button.
  withEdit?: boolean;
}) {
  const { pending, save } = useSave();
  const [deleting, setDeleting] = useState(false);
  return (
    <>
      <RowActions
        name={row.title}
        keep={0}
        busy={pending}
        className="relative z-10 justify-end"
        actions={[
          {
            label: "Open the public page",
            icon: ExternalLink,
            href: link,
            opens: "outside",
          },
          ...(canEdit
            ? [
                ...(withEdit
                  ? [{ label: "Edit", icon: Pencil, run: onEdit }]
                  : []),
                {
                  label: row.isOpen ? "Close (stop taking CVs)" : "Open again",
                  icon: row.isOpen ? DoorClosed : DoorOpen,
                  run: () =>
                    save(() => setCampaignOpen(row.id, !row.isOpen), {
                      notice: row.isOpen
                        ? "Closed. The page stops taking CVs."
                        : "Open again",
                      loud: true,
                    }),
                },
                {
                  label: "Delete",
                  icon: Trash2,
                  danger: true,
                  run: () => setDeleting(true),
                },
              ]
            : []),
        ]}
      />
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        question={`Delete ${row.title}?`}
        note={
          row.applications
            ? `Its ${row.applications} ${row.applications === 1 ? "application and CV go" : "applications and CVs go"} too, and the link stops working. Closing it keeps them.`
            : "The link stops working."
        }
        confirm="Delete"
        pending={pending}
        onConfirm={() =>
          save(() => deleteCampaign(row.id), {
            notice: "Campaign deleted",
            loud: true,
            done: () => {
              setDeleting(false);
              onDeleted?.();
            },
          })
        }
      />
    </>
  );
}
