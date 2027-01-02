"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Globe,
  Mail,
  MapPin,
  Phone,
  Send,
  Trash2,
} from "lucide-react";

import { deleteApplication } from "@/app/(admin)/hiring/actions";
import {
  activeBooking,
  BookingActions,
  bookingWhen,
  shortDate,
} from "@/components/admin/hiring/booking";
import { Interviews } from "@/components/admin/hiring/interviews";
import { InviteDialog } from "@/components/admin/hiring/invite";
import { MailThread } from "@/components/admin/hiring/mail";
import { useTab, useWide } from "@/components/admin/hiring/parts";
import { StatusPick } from "@/components/admin/hiring/status-pick";
import { ConfirmButton } from "@/components/admin/sales/controls";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ApplicationRow, CampaignRow, Scheduling } from "@/data/hiring";
import { dayKey } from "@/lib/booking/schedule";
import { fileSize, type ApplyAnswer } from "@/lib/hiring/fields";
import { cn } from "@/lib/utils";

const TABS = ["emails", "interview"] as const;

const day = (value: string) =>
  new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

// One candidate. The page is the conversation with them; their CV and answers
// open on top of it.
export function CandidateScreen({
  campaign,
  row,
  place,
  canEdit,
  scheduling,
  base,
}: {
  campaign: CampaignRow;
  row: ApplicationRow;
  // Where they sit in the campaign's list, to step through it.
  place: {
    number: number;
    total: number;
    before: string | null;
    after: string | null;
  };
  // Runs the campaign: may delete the application.
  canEdit: boolean;
  scheduling: Scheduling;
  // The campaign's own page.
  base: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useTab(TABS, "emails");
  const { pending, save } = useSave();

  return (
    <div className="flex flex-col lg:h-[calc(100dvh-6.75rem-var(--notice,0px))] lg:min-h-[36rem]">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="truncate text-2xl leading-8 font-semibold tracking-[-0.03em]">
            {row.fullName}
          </h1>
          <Facts row={row} />
        </div>
        <div className="flex items-center gap-2 max-sm:w-full max-sm:flex-wrap">
          <CvButton key={row.id} row={row} />
          <div className="w-36 max-sm:mr-auto max-sm:w-auto max-sm:min-w-32 max-sm:flex-1">
            <StatusPick row={row} canSetStatus={campaign.mayChange} />
          </div>
          <div className="flex items-center gap-2 max-sm:ml-auto max-sm:gap-0">
            {place.total > 1 ? (
              <div className="flex items-center">
                <Step to={place.before} base={base} tab={tab} label="Previous">
                  <ChevronLeft />
                </Step>
                <span className="text-muted-foreground px-1 text-[13px] whitespace-nowrap tabular-nums max-sm:hidden">
                  {place.number} of {place.total}
                </span>
                <Step to={place.after} base={base} tab={tab} label="Next">
                  <ChevronRight />
                </Step>
              </div>
            ) : null}
            {canEdit ? (
              <ConfirmButton
                variant="ghost"
                size="icon-lg"
                className="text-muted-foreground hover:text-destructive"
                aria-label="Delete application"
                question={`Delete ${row.fullName}'s application?`}
                note="Their CV goes too. This cannot be undone."
                confirm="Delete"
                pending={pending}
                onConfirm={() =>
                  save(() => deleteApplication(row.id), {
                    notice: "Application deleted",
                    loud: true,
                    done: () => router.push(base),
                  })
                }
              >
                <Trash2 />
              </ConfirmButton>
            ) : null}
          </div>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="mb-4 block">
        <TabsList className="h-10! w-full sm:w-fit">
          <TabsTrigger value="emails">Emails</TabsTrigger>
          <TabsTrigger value="interview">Interview</TabsTrigger>
        </TabsList>
      </Tabs>

      <section className="lg:border-border flex min-h-0 min-w-0 flex-1 flex-col lg:rounded-2xl lg:border lg:p-4">
        <MailThread
          key={row.id}
          row={row}
          campaign={campaign}
          scheduling={scheduling}
          canEdit={canEdit}
          className={cn("flex-1", tab !== "emails" && "hidden")}
        />
        <div
          className={cn(
            "min-h-0 flex-1 space-y-4 overflow-y-auto max-lg:overflow-visible",
            tab !== "interview" && "hidden",
          )}
        >
          <InterviewSide
            key={row.id}
            campaign={campaign}
            row={row}
            canEdit={canEdit}
            scheduling={scheduling}
          />
        </div>
      </section>
    </div>
  );
}

function Step({
  to,
  base,
  tab,
  label,
  children,
}: {
  to: string | null;
  base: string;
  tab: string;
  label: string;
  children: React.ReactNode;
}) {
  return to ? (
    <Button asChild variant="ghost" size="icon-lg">
      <Link
        href={`${base}/${to}${tab === "emails" ? "" : `?tab=${tab}`}`}
        aria-label={`${label} candidate`}
      >
        {children}
      </Link>
    </Button>
  ) : (
    <Button
      type="button"
      variant="ghost"
      size="icon-lg"
      disabled
      aria-label={`${label} candidate`}
    >
      {children}
    </Button>
  );
}

const FACT =
  "inline-flex min-w-0 max-w-full items-center gap-1.5 [&>svg]:size-3.5 [&>svg]:shrink-0";
const FACT_LINK = cn(
  FACT,
  "hover:text-foreground underline-offset-4 hover:underline",
);

function Facts({ row }: { row: ApplicationRow }) {
  const web = /^https?:\/\//i.test(row.link);
  return (
    <div className="text-muted-foreground mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] leading-5">
      <a href={`mailto:${row.email}`} className={FACT_LINK}>
        <Mail />
        <span className="truncate">{row.email}</span>
      </a>
      <a href={`tel:${row.phone.replace(/[^\d+]/g, "")}`} className={FACT_LINK}>
        <Phone />
        {row.phone}
      </a>
      {row.city ? (
        <span className={FACT}>
          <MapPin />
          {row.city}
        </span>
      ) : null}
      {row.link ? (
        web ? (
          <a
            href={row.link}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className={FACT_LINK}
          >
            <Globe />
            <span className="truncate">
              {row.link.replace(/^https?:\/\/(www\.)?|\/$/gi, "")}
            </span>
          </a>
        ) : (
          <span className={FACT}>
            <Globe />
            <span className="truncate">{row.link}</span>
          </span>
        )
      ) : null}
      <span>
        {row.addedByName
          ? `Added by ${row.addedByName}, ${day(row.createdAt)}`
          : `Applied ${day(row.createdAt)}`}
      </span>
    </div>
  );
}

// Their answers and the CV, on top of the page.
function CvButton({ row }: { row: ApplicationRow }) {
  const [open, setOpen] = useState(false);
  const wide = useWide();
  const answers: ApplyAnswer[] = [
    ...row.answers,
    ...(row.note ? [{ question: "Note", answer: row.note }] : []),
  ];
  const href = `/api/hiring/cv?id=${row.id}`;
  const pdf = row.cvType === "pdf";
  const shown = pdf && wide;
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="lg"
        onClick={() => setOpen(true)}
      >
        <FileText data-icon="inline-start" />
        {answers.length ? "CV and answers" : "CV"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          aria-describedby={undefined}
          // The PDF frame would take the focus, and with it the Escape key.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          className={cn(
            "flex max-h-[calc(100dvh-2rem)] flex-col gap-4 rounded-2xl p-5",
            shown ? "h-[calc(100dvh-3rem)]" : "overflow-y-auto sm:max-w-lg",
            shown && (answers.length ? "sm:max-w-6xl" : "sm:max-w-4xl"),
          )}
        >
          <DialogTitle className="truncate pr-8 text-lg leading-snug font-semibold tracking-[-0.015em]">
            {row.fullName}
          </DialogTitle>
          <div
            className={cn(
              "flex min-h-0 flex-1 flex-col gap-5",
              shown &&
                answers.length &&
                "lg:grid lg:grid-cols-[minmax(0,1fr)_20rem]",
            )}
          >
            <div className="flex min-h-0 flex-1 flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <p className="flex min-w-0 items-center gap-2 text-[14px] leading-5">
                  <FileText className="text-muted-foreground size-4 shrink-0" />
                  <span className="truncate">{row.cvName}</span>
                  <span className="text-muted-foreground shrink-0 text-[13px]">
                    {fileSize(row.cvSize)}
                  </span>
                </p>
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="shrink-0"
                >
                  <a href={href} target="_blank" rel="noopener noreferrer">
                    {pdf ? <ExternalLink data-icon="inline-start" /> : null}
                    {pdf ? "Open in a tab" : "Download"}
                  </a>
                </Button>
              </div>
              {shown ? (
                <iframe
                  src={`${href}#toolbar=0&navpanes=0&view=FitH`}
                  title={`${row.fullName}'s CV`}
                  className="min-h-0 w-full flex-1 rounded-xl bg-white"
                />
              ) : null}
            </div>
            {answers.length ? (
              <dl className="space-y-4 text-[14px] leading-6 lg:overflow-y-auto">
                {answers.map((item, index) => (
                  <div key={index}>
                    <dt className="text-muted-foreground text-[13px] leading-5">
                      {item.question}
                    </dt>
                    <dd className="break-words whitespace-pre-wrap">
                      {item.answer}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function InterviewSide({
  campaign,
  row,
  canEdit,
  scheduling,
}: {
  campaign: CampaignRow;
  row: ApplicationRow;
  canEdit: boolean;
  scheduling: Scheduling;
}) {
  const [inviting, setInviting] = useState(false);
  const may = scheduling.mayInvite;
  const going = row.bookings.filter((item) => item.status !== "cancelled");
  const cancelled = going.length
    ? null
    : (row.bookings.find((item) => item.status === "cancelled") ?? null);
  const booked = activeBooking(row);

  return (
    <>
      <div className="space-y-2">
        {going.map((item) => (
          <div
            key={item.id}
            className="bg-muted flex items-center justify-between gap-3 rounded-xl px-4 py-3"
          >
            <div className="min-w-0">
              <p className="text-[14px] leading-5 font-medium">
                {item.status === "booked"
                  ? bookingWhen(item)
                  : "Invited, no time picked yet"}
              </p>
              <p className="text-muted-foreground text-[13px] leading-5">
                {item.durationMinutes} min with {item.interviewerName}
                {item.status === "booked"
                  ? ""
                  : `, until ${shortDate(item.toDate)}`}
              </p>
            </div>
            <BookingActions item={item} name={row.fullName} may={may} />
          </div>
        ))}
        {cancelled ? (
          <p className="text-muted-foreground text-[13px] leading-5">
            {cancelled.cancelledBy === "candidate"
              ? "They cancelled"
              : "The interview was cancelled"}
            {cancelled.startsAt ? ` (${bookingWhen(cancelled)})` : ""}.
          </p>
        ) : null}
        {may ? (
          <Button
            type="button"
            variant={going.length ? "ghost" : "default"}
            size="lg"
            className={cn(going.length && "text-muted-foreground -ml-2")}
            onClick={() => setInviting(true)}
          >
            <Send data-icon="inline-start" />
            {going.length ? "Invite again" : "Invite to interview"}
          </Button>
        ) : null}
      </div>

      {campaign.mayChange || row.interviews.length || row.interviewCount ? (
        <div className="border-border border-t pt-4">
          <Interviews
            row={row}
            campaign={campaign}
            canEdit={canEdit}
            heldOn={
              booked?.startsAt ? dayKey(booked.startsAt, booked.timezone) : null
            }
          />
        </div>
      ) : null}

      <InviteDialog
        open={inviting}
        onClose={() => setInviting(false)}
        campaign={campaign}
        people={[{ id: row.id, name: row.fullName }]}
        scheduling={scheduling}
        canEdit={canEdit}
      />
    </>
  );
}
