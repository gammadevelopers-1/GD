"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ChevronRight,
  FileUp,
  Megaphone,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
  UsersRound,
} from "lucide-react";

import {
  archiveSetup,
  deleteCampaign,
  saveCampaign,
  setMembers,
} from "@/app/(admin)/sales/actions";
import {
  Blank,
  Figure,
  profileRow,
  profileTile,
  SalesHeading,
} from "@/components/admin/sales/parts";
import {
  ConfirmDialog,
  FormDialog,
  FormField,
} from "@/components/admin/sales/controls";
import { Choice } from "@/components/admin/sales/filter-bar";
import { useGoal } from "@/components/admin/sales/nav";
import { FormEnd } from "@/components/admin/sales/person-form";
import { ProfilesDialog } from "@/components/admin/sales/profiles-dialog";
import { useSave } from "@/components/admin/sales/use-save";
import { HoverLink, WaitIcon } from "@/components/admin/link-wait";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { leadSplit } from "@/lib/sales/split";
import type {
  CampaignRow,
  LinkedinProfile,
  SalesMember,
} from "@/lib/sales/types";
import { cn } from "@/lib/utils";

type Edit = (row: CampaignRow) => void;

const PATH = "/sales/campaigns";
const SHOWN = 2;
const MANY = 8;

const number = (value: number) => value.toLocaleString("en-US");

function left(rows: CampaignRow[]) {
  if (!rows.some((row) => row.leads)) return null;
  const waiting = rows.reduce((sum, row) => sum + leadSplit(row).waiting, 0);
  if (!waiting) return "Every lead is contacted";
  return `${number(waiting)} ${waiting === 1 ? "lead" : "leads"} to contact`;
}

export function CampaignsScreen({
  campaigns,
  profiles,
  canEdit,
  team,
  who,
}: {
  campaigns: CampaignRow[];
  profiles: LinkedinProfile[];
  canEdit: boolean;
  // Only for a Super Admin: whose leads to count, and who works on a campaign.
  team: SalesMember[] | null;
  who: string | null;
}) {
  const { goal, go } = useGoal(PATH);
  const shown = goal ? goal.get("who") : who;
  const [sharing, setSharing] = useState<CampaignRow | null>(null);
  const [editing, setEditing] = useState<CampaignRow | "new" | null>(null);
  const [listing, setListing] = useState(false);
  const active = campaigns.filter((item) => !item.archived);
  const archived = campaigns.filter((item) => item.archived);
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
        title="Campaigns"
        below={active.length ? left(active) : null}
      >
        {team ? (
          <Choice
            label="Person"
            value={shown}
            onChange={(id) => go(id ? `${PATH}?who=${id}` : PATH, true)}
            options={team}
          />
        ) : null}
        {canEdit ? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => setListing(true)}
          >
            <UserPlus data-icon="inline-start" />
            Add profile
          </Button>
        ) : null}
        {active.length ? create : null}
      </SalesHeading>

      {active.length ? (
        <CampaignList
          rows={active}
          canEdit={canEdit}
          onEdit={setEditing}
          onShare={team ? setSharing : undefined}
        />
      ) : (
        <Blank
          icon={Megaphone}
          title={archived.length ? "No active campaigns" : "No campaigns yet"}
          text={
            canEdit
              ? "Make one, then import its CSV."
              : "They show up here once one is made."
          }
          action={create}
        />
      )}

      {archived.length ? (
        <Collapsible className="mt-6">
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="lg"
              className="group -ml-2.5"
            >
              <ChevronRight className="size-3.5 transition-transform duration-150 group-data-[state=open]:rotate-90" />
              Archived
              <span className="text-muted-foreground tabular-nums">
                {archived.length}
              </span>
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-2">
            <CampaignList
              rows={archived}
              canEdit={canEdit}
              onEdit={setEditing}
              onShare={team ? setSharing : undefined}
            />
          </CollapsibleContent>
        </Collapsible>
      ) : null}

      <ProfilesDialog
        open={listing}
        profiles={profiles}
        onClose={() => setListing(false)}
      />
      <FormDialog
        open={Boolean(sharing)}
        onClose={() => setSharing(null)}
        title={`Who works on ${sharing?.name || "this campaign"}`}
      >
        {sharing && team ? (
          <PeopleForm
            campaign={sharing}
            team={team}
            onDone={() => setSharing(null)}
          />
        ) : null}
      </FormDialog>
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

const ROW =
  "relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-4 rounded-2xl px-4 transition-colors duration-150 @4xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)_minmax(0,1fr)_9.5rem_1.75rem] @4xl:px-5";

const PLAIN_ROW = "bg-muted hover:bg-secondary";

function CampaignList({
  rows,
  canEdit,
  onEdit,
  onShare,
}: {
  rows: CampaignRow[];
  canEdit: boolean;
  onEdit: Edit;
  onShare?: Edit;
}) {
  const dense = rows.length > MANY;
  return (
    <ul className={cn("@container", dense ? "space-y-2" : "space-y-3")}>
      {rows.map((row) => {
        const main = row.profiles?.[0];
        return (
          <li
            key={row.id}
            className={cn(
              ROW,
              main ? profileRow(main.color) : PLAIN_ROW,
              dense ? "py-3.5" : "py-5",
            )}
          >
            <div className="flex min-w-0 flex-col gap-1">
              <HoverLink
                href={`/sales/campaigns/${row.id}`}
                className="focus-visible:after:ring-gd-green block truncate text-lg leading-6 font-medium tracking-[-0.015em] outline-none! after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2"
              >
                {row.name || "Untitled campaign"}
              </HoverLink>
              <Makeup row={row} />
            </div>

            <Progress row={row} canEdit={canEdit} />

            {canEdit ? (
              <div className="@max-4xl:col-start-2 @max-4xl:row-start-1 @max-4xl:self-start @4xl:col-start-5">
                <RowMenu row={row} onEdit={onEdit} onShare={onShare} />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function Makeup({ row }: { row: CampaignRow }) {
  const profiles = row.profiles ?? [];
  const more = profiles.length - SHOWN;
  if (!row.leads) return null;
  return (
    <p className="text-muted-foreground flex min-w-0 items-center gap-x-3 text-[13px] leading-[18px]">
      <span className="shrink-0 tabular-nums">
        {number(row.leads)} {row.leads === 1 ? "lead" : "leads"}
      </span>
      {row.missed ? (
        <HoverLink
          href={`/sales/campaigns/${row.id}?missed=yes`}
          className="text-destructive relative z-10 shrink-0 rounded font-medium tabular-nums underline-offset-4 hover:underline"
        >
          {number(row.missed)} no {row.missed === 1 ? "show" : "shows"}
        </HoverLink>
      ) : null}
      {profiles.slice(0, SHOWN).map((item) => (
        <span key={item.id} className="flex min-w-0 items-center gap-1.5">
          <span
            aria-hidden
            className={cn(
              "size-2 shrink-0 rounded-full",
              profileTile(item.color),
            )}
          />
          <span className="truncate">{item.name}</span>
        </span>
      ))}
      {more > 0 ? (
        <span
          className="shrink-0 tabular-nums"
          title={profiles
            .slice(SHOWN)
            .map((item) => item.name)
            .join(", ")}
        >
          +{more}
        </span>
      ) : null}
    </p>
  );
}

const ACTION =
  "relative z-10 border-transparent bg-white font-medium tabular-nums shadow-xs hover:bg-white hover:shadow-md @max-4xl:ml-auto @4xl:w-full";

function Progress({ row, canEdit }: { row: CampaignRow; canEdit: boolean }) {
  const { replied, quiet, waiting } = leadSplit(row);
  return (
    <div className="flex items-center gap-6 @max-4xl:col-span-2 @4xl:contents">
      {row.leads ? (
        <>
          <Figure value={quiet} label="No reply" />
          <Figure value={replied} label="Replied" good={replied > 0} />
        </>
      ) : (
        <span className="text-muted-foreground text-[13px] @4xl:col-span-2">
          No leads yet
        </span>
      )}
      {waiting ? (
        <Button asChild variant="outline" size="lg" className={ACTION}>
          <HoverLink href={`/sales/campaigns/${row.id}?stage=sourced`}>
            {number(waiting)} to contact
          </HoverLink>
        </Button>
      ) : row.leads ? (
        <span className="text-muted-foreground text-[13px] @max-4xl:ml-auto @4xl:text-center">
          All contacted
        </span>
      ) : canEdit && !row.archived ? (
        <Button asChild variant="outline" size="lg" className={ACTION}>
          <HoverLink href={`/sales/import?campaign=${row.id}`} mark={false}>
            <WaitIcon icon={FileUp} data-icon="inline-start" />
            Import CSV
          </HoverLink>
        </Button>
      ) : null}
    </div>
  );
}

function RowMenu({
  row,
  onEdit,
  onShare,
}: {
  row: CampaignRow;
  onEdit: Edit;
  onShare?: Edit;
}) {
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
            {pending ? <Spinner /> : <MoreHorizontal />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem onSelect={() => onEdit(row)}>
            <Pencil className="size-3.5" />
            Rename
          </DropdownMenuItem>
          {onShare ? (
            <DropdownMenuItem onSelect={() => onShare(row)}>
              <UsersRound className="size-3.5" />
              People
            </DropdownMenuItem>
          ) : null}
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
              ? "Its 1 lead goes too. If you worked on it, importing it again brings it back."
              : `Its ${number(row.leads)} leads go too. The ones you worked on come back if you import them again.`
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

function PeopleForm({
  campaign,
  team,
  onDone,
}: {
  campaign: CampaignRow;
  team: SalesMember[];
  onDone: () => void;
}) {
  const [picked, setPicked] = useState<string[]>(campaign.members ?? []);
  const { pending, problem, save } = useSave();
  return (
    <form
      className="space-y-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        save(() => setMembers(campaign.id, picked), {
          notice: "People saved",
          done: onDone,
        });
      }}
    >
      <ul className="divide-border divide-y">
        {team.map((member) => (
          <li key={member.id}>
            <Label className="flex items-center gap-3 py-2.5 font-normal">
              <Checkbox
                checked={picked.includes(member.id)}
                onCheckedChange={(on) =>
                  setPicked((before) =>
                    on
                      ? [...before, member.id]
                      : before.filter((id) => id !== member.id),
                  )
                }
              />
              {member.name}
            </Label>
          </li>
        ))}
      </ul>
      <FormEnd
        pending={pending}
        label="Save"
        problem={problem?.message}
        onCancel={onDone}
      />
    </form>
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
          className="h-9 md:h-8"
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
