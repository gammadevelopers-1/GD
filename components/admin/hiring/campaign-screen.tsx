"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { FileText, Inbox, Pencil, Trash2, UserPlus } from "lucide-react";

import {
  deleteApplication,
  setApplicationStatus,
} from "@/app/(admin)/hiring/actions";
import { AddApplicantForm } from "@/components/admin/hiring/add-applicant";
import { CampaignForm } from "@/components/admin/hiring/campaign-form";
import { GuidePanel } from "@/components/admin/hiring/interview-guide";
import { Interviews, ScoreChip } from "@/components/admin/hiring/interviews";
import {
  MailboxPanel,
  MailSection,
  MailTag,
} from "@/components/admin/hiring/mail";
import { CampaignMenu } from "@/components/admin/hiring/hiring-screen";
import {
  BookingSection,
  BookingTag,
  SchedulingPanel,
} from "@/components/admin/hiring/scheduling";
import {
  careersLink,
  CopyLink,
  metaLine,
  OpenBadge,
} from "@/components/admin/hiring/parts";
import {
  Choose,
  ConfirmDialog,
  FormDialog,
  Pills,
} from "@/components/admin/sales/controls";
import {
  Blank,
  Panel,
  SalesHeading,
  ToneBadge,
} from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import type { ApplicationRow, CampaignRow, Scheduling } from "@/data/hiring";
import {
  fileSize,
  STATUSES,
  type ApplicationStatus,
} from "@/lib/hiring/fields";
import { timeAgo } from "@/lib/projects/format";
import { cn } from "@/lib/utils";

const TONE: Record<
  ApplicationStatus,
  "ok" | "warning" | "danger" | "info" | "muted"
> = {
  new: "info",
  shortlisted: "warning",
  interview: "warning",
  rejected: "muted",
  hired: "ok",
};

const LABEL = Object.fromEntries(
  STATUSES.map((status) => [status.value, status.label]),
) as Record<ApplicationStatus, string>;

const cvHref = (id: string) => `/api/hiring/cv?id=${id}`;

const day = (value: string) =>
  new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

export function CampaignScreen({
  campaign,
  applications,
  origin,
  canEdit,
  access = null,
  backTo = "/hiring",
  scheduling = null,
  here,
}: {
  campaign: CampaignRow;
  applications: ApplicationRow[];
  origin: string;
  // Runs the campaign: edit, close, delete, delete applications.
  canEdit: boolean;
  // Who else can see it. Only for people who run the campaign.
  access?: React.ReactNode;
  // Where to go after the campaign is deleted.
  backTo?: string;
  // Interview scheduling, when this person may invite people.
  scheduling?: Scheduling | null;
  // This page's own path, to come back to after connecting a calendar.
  here: string;
}) {
  const router = useRouter();
  const canSetStatus = campaign.mayChange;
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [shown, setShown] = useState("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const link = careersLink(origin, campaign.slug);
  const meta = metaLine([campaign.location, campaign.workType]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of applications)
      map.set(row.status, (map.get(row.status) ?? 0) + 1);
    return map;
  }, [applications]);
  const rows =
    shown === "all"
      ? applications
      : applications.filter((row) => row.status === shown);
  const opened = applications.find((row) => row.id === openId) ?? null;

  return (
    <div className="mx-auto max-w-6xl">
      <SalesHeading
        title={campaign.title}
        note={<OpenBadge open={campaign.isOpen} />}
        below={meta || null}
      >
        {canEdit ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => setEditing(true)}
            >
              <Pencil data-icon="inline-start" />
              Edit
            </Button>
            <Button type="button" size="lg" onClick={() => setAdding(true)}>
              <UserPlus data-icon="inline-start" />
              Add applicant
            </Button>
          </>
        ) : null}
        <CampaignMenu
          row={campaign}
          link={link}
          canEdit={canEdit}
          onEdit={() => setEditing(true)}
          onDeleted={() => router.push(backTo)}
          withEdit={false}
        />
      </SalesHeading>

      <Panel soft className="mb-6">
        {campaign.isOpen ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-muted-foreground text-[13px] leading-5">
                {canEdit
                  ? "Public link. Share it anywhere: every CV sent here lands below."
                  : "The role's public page. CVs sent there land below."}
              </p>
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                className="block truncate text-[15px] font-medium underline-offset-4 select-all hover:underline"
              >
                {link}
              </a>
            </div>
            <CopyLink link={link} className="shrink-0" />
          </div>
        ) : (
          <p className="text-muted-foreground text-[13px] leading-5">
            {canEdit
              ? "Closed. The public page says the role is closed and takes no new CVs. Open it again from the menu to take more."
              : "Closed. The role takes no new CVs."}
          </p>
        )}
      </Panel>

      {access}

      {canEdit || canSetStatus ? (
        <GuidePanel campaign={campaign} canEdit={canEdit} />
      ) : null}

      {canEdit && scheduling ? (
        <MailboxPanel mailbox={scheduling.mailbox} back={here} />
      ) : null}

      {scheduling?.mayInvite ? (
        <SchedulingPanel
          scheduling={scheduling}
          campaignId={campaign.id}
          back={here}
          applications={applications}
        />
      ) : null}

      {applications.length ? (
        <>
          <div className="mb-4">
            <Pills
              label="Show"
              value={shown}
              onChange={setShown}
              options={[
                { value: "all", label: `All ${applications.length}` },
                ...STATUSES.filter((status) => counts.get(status.value)).map(
                  (status) => ({
                    value: status.value,
                    label: `${status.label} ${counts.get(status.value)}`,
                  }),
                ),
              ]}
            />
          </div>
          <ul className="@container space-y-2">
            {rows.map((row) => (
              <ApplicantRow
                key={row.id}
                row={row}
                canSetStatus={canSetStatus}
                onOpen={() => setOpenId(row.id)}
              />
            ))}
          </ul>
        </>
      ) : (
        <Blank
          icon={Inbox}
          title="No applications yet"
          text={
            !canEdit
              ? campaign.isOpen
                ? "New CVs show up here as they come in."
                : "This role is closed and takes no new CVs."
              : campaign.isOpen
                ? "Share the link above. You get an alert and an email for every CV."
                : "Open the campaign again to take CVs."
          }
        />
      )}

      <FormDialog
        open={editing}
        onClose={() => setEditing(false)}
        title="Edit campaign"
        wide
      >
        {editing ? (
          <CampaignForm campaign={campaign} onDone={() => setEditing(false)} />
        ) : null}
      </FormDialog>

      <FormDialog
        open={adding}
        onClose={() => setAdding(false)}
        title="Add applicant"
        note="For someone who sent their CV on WhatsApp or anywhere else. They join this list like everyone who applied on the careers page."
        wide
      >
        {adding ? (
          <AddApplicantForm
            campaignId={campaign.id}
            question={campaign.question}
            onDone={() => setAdding(false)}
          />
        ) : null}
      </FormDialog>

      <FormDialog
        open={Boolean(opened)}
        onClose={() => setOpenId(null)}
        title={opened?.fullName ?? ""}
        note={
          opened
            ? opened.addedByName
              ? `Added by ${opened.addedByName} on ${day(opened.createdAt)}`
              : `Applied ${day(opened.createdAt)}`
            : null
        }
        wide
      >
        {opened ? (
          <ApplicantDetail
            row={opened}
            campaign={campaign}
            question={campaign.question}
            canEdit={canEdit}
            canSetStatus={canSetStatus}
            scheduling={scheduling}
            onGone={() => setOpenId(null)}
          />
        ) : null}
      </FormDialog>
    </div>
  );
}

const ROW =
  "bg-muted hover:bg-secondary relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-3 rounded-2xl px-4 py-3.5 transition-colors duration-150 @4xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_7rem_10rem_auto] @4xl:px-5";

function ApplicantRow({
  row,
  canSetStatus,
  onOpen,
}: {
  row: ApplicationRow;
  canSetStatus: boolean;
  onOpen: () => void;
}) {
  return (
    <li className={ROW}>
      <div className="min-w-0">
        <button
          type="button"
          onClick={onOpen}
          className="focus-visible:after:ring-gd-green block max-w-full truncate text-left text-[15px] leading-6 font-medium outline-none! after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2"
        >
          {row.fullName}
        </button>
        <p className="text-muted-foreground flex min-w-0 items-center gap-2 text-[13px] leading-[18px]">
          <span className="truncate">{row.email}</span>
          {row.averageScore !== null ? (
            <ScoreChip score={row.averageScore} />
          ) : null}
          <BookingTag row={row} />
          <MailTag row={row} />
        </p>
      </div>
      <p className="text-muted-foreground truncate text-[13px] leading-[18px] @max-4xl:hidden">
        {metaLine([row.phone, row.city])}
      </p>
      <p
        className="text-muted-foreground text-[13px] leading-[18px] @max-4xl:hidden"
        title={day(row.createdAt)}
      >
        {timeAgo(row.createdAt)}
      </p>
      <div className="relative z-10 @max-4xl:col-span-2 @max-4xl:row-start-2">
        <StatusPick row={row} canSetStatus={canSetStatus} />
      </div>
      <div className="relative z-10 flex justify-end @max-4xl:col-start-2 @max-4xl:row-start-1">
        <Button asChild variant="outline" size="lg">
          <a href={cvHref(row.id)} target="_blank" rel="noopener noreferrer">
            <FileText data-icon="inline-start" />
            CV
          </a>
        </Button>
      </div>
    </li>
  );
}

function StatusPick({
  row,
  canSetStatus,
}: {
  row: ApplicationRow;
  canSetStatus: boolean;
}) {
  const { pending, save } = useSave();
  if (!canSetStatus)
    return <ToneBadge tone={TONE[row.status]}>{LABEL[row.status]}</ToneBadge>;
  return (
    <Choose
      label={`Status of ${row.fullName}`}
      value={row.status}
      disabled={pending}
      onChange={(status) =>
        save(() => setApplicationStatus(row.id, status), { loud: true })
      }
      options={STATUSES.map((status) => ({
        value: status.value,
        label: status.label,
      }))}
    />
  );
}

function ApplicantDetail({
  row,
  campaign,
  question,
  canEdit,
  canSetStatus,
  scheduling,
  onGone,
}: {
  row: ApplicationRow;
  campaign: CampaignRow;
  question: string;
  canEdit: boolean;
  canSetStatus: boolean;
  scheduling: Scheduling | null;
  onGone: () => void;
}) {
  const { pending, save } = useSave();
  const [deleting, setDeleting] = useState(false);
  // While an interview is being written, the rest steps aside. Interviews
  // stays in the same place so its form keeps what was typed.
  const [interviewing, setInterviewing] = useState(false);
  const facts: { label: string; value: React.ReactNode }[] = [
    {
      label: "Email",
      value: (
        <a
          className="underline-offset-4 hover:underline"
          href={`mailto:${row.email}`}
        >
          {row.email}
        </a>
      ),
    },
    {
      label: "Phone",
      value: (
        <a
          className="underline-offset-4 hover:underline"
          href={`tel:${row.phone.replace(/[^\d+]/g, "")}`}
        >
          {row.phone}
        </a>
      ),
    },
    ...(row.city ? [{ label: "City", value: row.city }] : []),
    ...(row.link
      ? [
          {
            label: "Link",
            value: /^https?:\/\//i.test(row.link) ? (
              <a
                className="break-all underline-offset-4 hover:underline"
                href={row.link}
                target="_blank"
                rel="noopener noreferrer nofollow"
              >
                {row.link}
              </a>
            ) : (
              <span className="break-all">{row.link}</span>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-5">
      {interviewing ? null : (
        <>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[7rem_minmax(0,1fr)]">
            {facts.map((fact) => (
              <div key={fact.label} className="contents">
                <dt className="text-muted-foreground text-[13px] leading-6">
                  {fact.label}
                </dt>
                <dd className="min-w-0 text-[14px] leading-6">{fact.value}</dd>
              </div>
            ))}
          </dl>

          {row.note ? (
            <div>
              <p className="text-muted-foreground mb-1.5 text-[13px]">
                {question ? `Their answer to: ${question}` : "Their note"}
              </p>
              <p className="bg-muted rounded-xl px-4 py-3 text-[14px] leading-6 whitespace-pre-wrap">
                {row.note}
              </p>
            </div>
          ) : null}

          <div className="bg-muted flex items-center justify-between gap-3 rounded-xl px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <FileText className="text-muted-foreground size-5 shrink-0" />
              <div className="min-w-0">
                <p className="truncate text-[14px] font-medium">{row.cvName}</p>
                <p className="text-muted-foreground text-[12px]">
                  {row.cvType.toUpperCase()} · {fileSize(row.cvSize)}
                </p>
              </div>
            </div>
            <Button asChild variant="outline" size="lg">
              <a
                href={cvHref(row.id)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {row.cvType === "pdf" ? "Open CV" : "Download CV"}
              </a>
            </Button>
          </div>
        </>
      )}

      {interviewing ? null : (
        <BookingSection
          row={row}
          campaignId={campaign.id}
          scheduling={scheduling}
        />
      )}

      {interviewing || !scheduling ? null : (
        <MailSection row={row} mailbox={scheduling.mailbox} />
      )}

      <Interviews
        row={row}
        campaign={campaign}
        canEdit={canEdit}
        onFormOpen={setInterviewing}
      />

      {interviewing ? null : (
        <>
          <div
            className={cn(
              "flex flex-col gap-3 sm:flex-row sm:items-center",
              canEdit ? "sm:justify-between" : "sm:justify-start",
            )}
          >
            <div className="w-full sm:w-48">
              <StatusPick row={row} canSetStatus={canSetStatus} />
            </div>
            {canEdit ? (
              <Button
                type="button"
                variant="ghost"
                size="lg"
                className="text-destructive hover:text-destructive"
                onClick={() => setDeleting(true)}
              >
                <Trash2 data-icon="inline-start" />
                Delete application
              </Button>
            ) : null}
          </div>

          <ConfirmDialog
            open={deleting}
            onClose={() => setDeleting(false)}
            question={`Delete ${row.fullName}'s application?`}
            note="Their CV goes too. This cannot be undone."
            confirm="Delete"
            pending={pending}
            onConfirm={() =>
              save(() => deleteApplication(row.id), {
                notice: "Application deleted",
                loud: true,
                done: () => {
                  setDeleting(false);
                  onGone();
                },
              })
            }
          />
        </>
      )}
    </div>
  );
}
