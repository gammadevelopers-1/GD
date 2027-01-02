"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Inbox, Send, UserPlus } from "lucide-react";

import { AddApplicantForm } from "@/components/admin/hiring/add-applicant";
import { activeBooking, BookingTag } from "@/components/admin/hiring/booking";
import { CampaignForm } from "@/components/admin/hiring/campaign-form";
import { CampaignMenu } from "@/components/admin/hiring/hiring-screen";
import { GuideTab } from "@/components/admin/hiring/interview-guide";
import { ScoreChip } from "@/components/admin/hiring/interviews";
import { InterviewsTab } from "@/components/admin/hiring/interviews-tab";
import { InviteDialog } from "@/components/admin/hiring/invite";
import { MailTag } from "@/components/admin/hiring/mail";
import {
  careersLink,
  CopyLink,
  metaLine,
  OpenSwitch,
  useTab,
} from "@/components/admin/hiring/parts";
import { PeopleTab, type People } from "@/components/admin/hiring/people-tab";
import { StatusPick } from "@/components/admin/hiring/status-pick";
import { FormDialog, Pills } from "@/components/admin/sales/controls";
import { Blank, SalesHeading } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ApplicationRow, CampaignRow, Scheduling } from "@/data/hiring";
import { STATUSES } from "@/lib/hiring/fields";
import { timeAgo } from "@/lib/projects/format";

const TABS = ["applicants", "interviews", "guide", "people"] as const;

export function CampaignScreen({
  campaign,
  applications,
  origin,
  canEdit,
  people = null,
  base = "/hiring",
  backTo = "/hiring",
  scheduling,
  now,
}: {
  campaign: CampaignRow;
  applications: ApplicationRow[];
  origin: string;
  // Runs the campaign: edit, close, delete, delete applications.
  canEdit: boolean;
  // Who else can see it. Only for people who run the campaign.
  people?: People | null;
  // Where a campaign's pages live: "/hiring" or "/portal/hiring".
  base?: string;
  // Where to go after the campaign is deleted.
  backTo?: string;
  scheduling: Scheduling;
  now: number;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [tab, setTab] = useTab(TABS, "applicants");
  const link = careersLink(origin, campaign.slug);
  const meta = metaLine([campaign.location, campaign.workType]);
  const waiting = scheduling.mayInvite
    ? applications.filter(
        (row) => row.status === "shortlisted" && !activeBooking(row),
      )
    : [];

  const tabs: { value: (typeof TABS)[number]; label: string }[] = [
    { value: "applicants", label: "Applicants" },
    { value: "interviews", label: "Interviews" },
    ...(canEdit || campaign.mayChange
      ? [{ value: "guide" as const, label: "Guide" }]
      : []),
    ...(people ? [{ value: "people" as const, label: "People" }] : []),
  ];
  const shown = tabs.some((item) => item.value === tab) ? tab : "applicants";

  return (
    <div className="mx-auto max-w-6xl">
      <SalesHeading
        title={campaign.title}
        note={<OpenSwitch row={campaign} canEdit={canEdit} />}
        below={meta || null}
      >
        <CopyLink link={link} />
        {canEdit ? (
          <Button type="button" size="lg" onClick={() => setAdding(true)}>
            <UserPlus data-icon="inline-start" />
            Add applicant
          </Button>
        ) : null}
        <CampaignMenu
          row={campaign}
          link={link}
          canEdit={canEdit}
          onEdit={() => setEditing(true)}
          onDeleted={() => router.push(backTo)}
        />
      </SalesHeading>

      <Tabs value={shown} onValueChange={setTab} className="mb-5 block">
        <TabsList className="h-10! w-full sm:w-fit">
          {tabs.map((item) => (
            <TabsTrigger
              key={item.value}
              value={item.value}
              className="sm:px-4"
            >
              {item.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {shown === "applicants" ? (
        <Applicants
          campaign={campaign}
          applications={applications}
          canEdit={canEdit}
          base={`${base}/${campaign.id}`}
          waiting={waiting.length}
          onInvite={() => setInviting(true)}
        />
      ) : shown === "interviews" ? (
        <InterviewsTab
          campaign={campaign}
          applications={applications}
          scheduling={scheduling}
          canEdit={canEdit}
          base={base}
          now={now}
          waiting={waiting.length}
          onInvite={() => setInviting(true)}
          onPeople={people ? () => setTab("people") : null}
        />
      ) : shown === "guide" ? (
        <GuideTab campaign={campaign} canEdit={canEdit} />
      ) : people ? (
        <PeopleTab
          campaignId={campaign.id}
          people={people}
          interviewers={scheduling.interviewers}
        />
      ) : null}

      <InviteDialog
        open={inviting}
        onClose={() => setInviting(false)}
        campaign={campaign}
        people={waiting.map((row) => ({ id: row.id, name: row.fullName }))}
        scheduling={scheduling}
        canEdit={canEdit}
      />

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
        note="For someone who sent their CV on WhatsApp or anywhere else."
        wide
      >
        {adding ? (
          <AddApplicantForm
            campaignId={campaign.id}
            questions={campaign.questions}
            onDone={() => setAdding(false)}
          />
        ) : null}
      </FormDialog>
    </div>
  );
}

function Applicants({
  campaign,
  applications,
  canEdit,
  base,
  waiting,
  onInvite,
}: {
  campaign: CampaignRow;
  applications: ApplicationRow[];
  canEdit: boolean;
  base: string;
  waiting: number;
  onInvite: () => void;
}) {
  const [status, setStatus] = useState("all");
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of applications)
      map.set(row.status, (map.get(row.status) ?? 0) + 1);
    return map;
  }, [applications]);
  const shown = counts.get(status) ? status : "all";
  const rows =
    shown === "all"
      ? applications
      : applications.filter((row) => row.status === shown);

  if (!applications.length)
    return (
      <Blank
        icon={Inbox}
        title="No applicants yet"
        text={
          !campaign.isOpen
            ? "This role is closed and takes no new CVs."
            : canEdit
              ? "Share the link. You get an alert and an email for every CV."
              : "New CVs show up here as they come in."
        }
      />
    );

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Pills
            label="Show"
            value={shown}
            onChange={setStatus}
            options={[
              { value: "all", label: `All ${applications.length}` },
              ...STATUSES.filter((item) => counts.get(item.value)).map(
                (item) => ({
                  value: item.value,
                  label: `${item.label} ${counts.get(item.value)}`,
                }),
              ),
            ]}
          />
        </div>
        {waiting ? (
          <Button type="button" size="lg" variant="outline" onClick={onInvite}>
            <Send data-icon="inline-start" />
            Invite shortlisted ({waiting})
          </Button>
        ) : null}
      </div>
      <ul className="@container space-y-1.5">
        {rows.map((row) => (
          <li
            key={row.id}
            className="bg-muted hover:bg-secondary relative grid grid-cols-[minmax(0,1fr)_8.5rem] items-center gap-x-4 rounded-2xl px-4 py-3 transition-colors duration-150 @3xl:grid-cols-[minmax(0,1fr)_auto_6.5rem_9rem] @3xl:px-5"
          >
            <div className="min-w-0">
              <Link
                href={`${base}/${row.id}`}
                prefetch={false}
                className="focus-visible:after:ring-gd-green block truncate text-[15px] leading-6 font-medium outline-none! after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2"
              >
                {row.fullName}
              </Link>
              <p className="text-muted-foreground truncate text-[13px] leading-[18px]">
                {row.email}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 empty:hidden @max-3xl:col-span-2 @max-3xl:row-start-2 @max-3xl:mt-2 @3xl:justify-end">
              <MailTag row={row} />
              <BookingTag row={row} />
              {row.averageScore !== null ? (
                <ScoreChip score={row.averageScore} />
              ) : null}
            </div>
            <p className="text-muted-foreground text-[13px] leading-[18px] @max-3xl:hidden @3xl:col-start-3">
              {timeAgo(row.createdAt)}
            </p>
            <div className="relative z-10 flex justify-end @max-3xl:col-start-2 @max-3xl:row-start-1 @3xl:col-start-4">
              <StatusPick row={row} canSetStatus={campaign.mayChange} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
