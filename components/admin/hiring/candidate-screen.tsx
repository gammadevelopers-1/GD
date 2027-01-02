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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ApplicationRow, CampaignRow, Scheduling } from "@/data/hiring";
import { dayKey } from "@/lib/booking/schedule";
import { fileSize, type ApplyAnswer } from "@/lib/hiring/fields";
import { cn } from "@/lib/utils";

const TABS = ["cv", "emails", "interview"] as const;

const day = (value: string) =>
  new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

// One candidate, end to end: who they are and their CV on one side, the
// emails and the interview on the other. On a phone the three are tabs.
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
  const wide = useWide();
  const [tab, setTab] = useTab(TABS, "cv");
  const { pending, save } = useSave();
  const shown = wide && tab === "cv" ? "emails" : tab;

  return (
    <div className="flex flex-col lg:h-[calc(100dvh-6.75rem-var(--notice,0px))] lg:min-h-[36rem]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="truncate text-2xl leading-8 font-semibold tracking-[-0.03em]">
            {row.fullName}
          </h1>
          <p className="text-muted-foreground truncate text-[13px] leading-5">
            {row.addedByName
              ? `Added by ${row.addedByName}, ${day(row.createdAt)}`
              : `Applied ${day(row.createdAt)}`}
          </p>
        </div>
        <div className="flex items-center gap-2 max-sm:w-full">
          <div className="w-36 max-sm:mr-auto">
            <StatusPick row={row} canSetStatus={campaign.mayChange} />
          </div>
          {place.total > 1 ? (
            <div className="flex items-center">
              <Step to={place.before} base={base} tab={tab} label="Previous">
                <ChevronLeft />
              </Step>
              <span className="text-muted-foreground px-1 text-[13px] whitespace-nowrap tabular-nums">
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

      <Tabs
        value={shown}
        onValueChange={setTab}
        className="mb-4 block lg:hidden"
      >
        <TabsList className="h-10! w-full">
          <TabsTrigger value="cv">CV</TabsTrigger>
          <TabsTrigger value="emails">Emails</TabsTrigger>
          <TabsTrigger value="interview">Interview</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="grid min-h-0 flex-1 gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(22rem,1fr)]">
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-col gap-4",
            tab !== "cv" && "max-lg:hidden",
          )}
        >
          <Facts row={row} />
          <Cv row={row} inline={wide} />
        </div>

        <section
          className={cn(
            "lg:border-border flex min-h-0 min-w-0 flex-col lg:rounded-2xl lg:border lg:p-4",
            tab === "cv" && "max-lg:hidden",
          )}
        >
          <Tabs
            value={shown}
            onValueChange={setTab}
            className="mb-3 block max-lg:hidden"
          >
            <TabsList className="w-full">
              <TabsTrigger value="emails">Emails</TabsTrigger>
              <TabsTrigger value="interview">Interview</TabsTrigger>
            </TabsList>
          </Tabs>
          <MailThread
            key={row.id}
            row={row}
            campaign={campaign}
            scheduling={scheduling}
            canEdit={canEdit}
            className={cn("flex-1", shown === "interview" && "hidden")}
          />
          <div
            className={cn(
              "min-h-0 flex-1 space-y-4 overflow-y-auto max-lg:overflow-visible",
              shown !== "interview" && "hidden",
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
        href={`${base}/${to}${tab === "cv" ? "" : `?tab=${tab}`}`}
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
  "text-foreground inline-flex min-w-0 max-w-full items-center gap-1.5 [&>svg]:text-muted-foreground [&>svg]:size-4 [&>svg]:shrink-0";

function Facts({ row }: { row: ApplicationRow }) {
  const web = /^https?:\/\//i.test(row.link);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-[14px] leading-6">
        <a
          href={`mailto:${row.email}`}
          className={cn(FACT, "underline-offset-4 hover:underline")}
        >
          <Mail />
          <span className="truncate">{row.email}</span>
        </a>
        <a
          href={`tel:${row.phone.replace(/[^\d+]/g, "")}`}
          className={cn(FACT, "underline-offset-4 hover:underline")}
        >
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
              className={cn(FACT, "underline-offset-4 hover:underline")}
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
      </div>

      <Answers
        items={[
          ...row.answers,
          ...(row.note ? [{ question: "Note", answer: row.note }] : []),
        ]}
      />
    </div>
  );
}

// Folded to the start of the first answer, so the CV stays in view.
function Answers({ items }: { items: ApplyAnswer[] }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  const [{ answer }] = items;
  const folds =
    items.length > 1 || answer.length > 220 || answer.split("\n").length > 3;
  return (
    <div className="text-[14px] leading-6">
      <dl
        className={cn(
          "space-y-3",
          open && "lg:max-h-[40dvh] lg:overflow-y-auto",
        )}
      >
        {(open ? items : items.slice(0, 1)).map((item, index) => (
          <div key={index}>
            <dt className="text-muted-foreground text-[13px] leading-5">
              {item.question}
            </dt>
            <dd
              className={cn(
                "break-words whitespace-pre-wrap",
                !open && "line-clamp-3",
              )}
            >
              {item.answer}
            </dd>
          </div>
        ))}
      </dl>
      {folds ? (
        <button
          type="button"
          onClick={() => setOpen((was) => !was)}
          className="text-muted-foreground hover:text-foreground mt-1 text-[13px] underline-offset-4 hover:underline"
        >
          {open
            ? "Show less"
            : items.length > 1
              ? `Show all ${items.length} answers`
              : "Show all"}
        </button>
      ) : null}
    </div>
  );
}

// The CV itself. A phone cannot show a PDF inside a page and no browser can
// show a Word file, so those get a button.
function Cv({ row, inline }: { row: ApplicationRow; inline: boolean }) {
  const href = `/api/hiring/cv?id=${row.id}`;
  const pdf = row.cvType === "pdf";
  return (
    <div className="border-border flex min-h-0 flex-col overflow-hidden rounded-2xl border lg:flex-1">
      <div className="bg-muted flex items-center justify-between gap-3 px-4 py-2.5">
        <p className="flex min-w-0 items-center gap-2 text-[14px] leading-5">
          <FileText className="text-muted-foreground size-4 shrink-0" />
          <span className="truncate">{row.cvName}</span>
          <span className="text-muted-foreground shrink-0 text-[13px] max-sm:hidden">
            {fileSize(row.cvSize)}
          </span>
        </p>
        <Button asChild variant="outline" size="lg" className="shrink-0">
          <a href={href} target="_blank" rel="noopener noreferrer">
            {pdf ? <ExternalLink data-icon="inline-start" /> : null}
            {pdf ? "Open" : "Download"}
          </a>
        </Button>
      </div>
      {inline ? (
        pdf ? (
          <iframe
            key={row.id}
            src={`${href}#toolbar=0&navpanes=0&view=FitH`}
            title={`${row.fullName}'s CV`}
            className="min-h-0 w-full flex-1 bg-white"
          />
        ) : (
          <p className="text-muted-foreground flex flex-1 items-center justify-center px-6 text-center text-[14px] leading-6">
            This CV is a Word file, which a browser cannot show. Download it to
            read it.
          </p>
        )
      ) : null}
    </div>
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
