import type { Metadata } from "next";
import { Banknote, CalendarClock, FileSignature, Video } from "lucide-react";

import { AheadLink } from "@/components/admin/ahead";
import { ReadAll } from "@/components/admin/announcements/strip";
import { AnnouncementsToday } from "@/components/admin/announcements/today";
import { PageAlerts } from "@/components/admin/page-alerts";
import { PageHeading } from "@/components/admin/page-heading";
import { PushPrompt } from "@/components/admin/push-prompt";
import { ClientTaskTable } from "@/components/portal/work/client-task-table";
import { Button } from "@/components/ui/button";
import { getClientMeetings } from "@/data/client-meetings";
import { getPayments } from "@/data/client-payments";
import { getClientContracts, openClientProject } from "@/data/client-portal";
import { PANEL } from "@/lib/admin-ui";
import {
  clockOf,
  formatRange,
  formatShortDay,
  formatTime,
  relativeDay,
  zoneCity,
} from "@/lib/booking/schedule";
import type { ClientMeeting } from "@/lib/clients/meeting";
import { clientPage } from "@/lib/clients/pages";
import { paymentText, type ClientPayment } from "@/lib/clients/payments";
import {
  revisionLabel,
  waitsForClient,
  type ContractRow,
} from "@/lib/contracts/contract";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };

type Props = { params: Promise<{ projectId: string }> };

function greeting(zone: string) {
  const hour = Number(clockOf(new Date(), zone).slice(0, 2));
  if (hour < 5 || hour >= 17) return "Good evening";
  return hour < 12 ? "Good morning" : "Good afternoon";
}

export default async function ClientDashboard({ params }: Props) {
  const { projectId } = await params;
  const { viewer, work, project, zone } = await openClientProject(projectId);
  // Meetings of all their projects, so none is missed.
  const [meetings, contracts, allPayments] = await Promise.all([
    getClientMeetings(),
    getClientContracts(project.id),
    getPayments(project.id),
  ]);
  const payments = allPayments.filter((payment) => !payment.paidAt);
  const waiting = contracts.filter(waitsForClient);
  const tasks = work.tasks.filter((task) =>
    ["in_progress", "in_review"].includes(task.status),
  );

  return (
    <div className="mx-auto max-w-6xl">
      <PageAlerts path={clientPage(project.id)} />
      <PageHeading
        title={`${greeting(zone)}, ${viewer.fullName.split(/[\s@]+/)[0]}`}
      />
      <ReadAll />
      <AnnouncementsToday className="mb-5" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Next meeting">
          <Meetings
            meetings={meetings}
            zone={zone}
            showProject={work.projects.length > 1}
          />
        </Panel>
        <Panel title="Waiting for you" count={waiting.length + payments.length}>
          {waiting.length || payments.length ? (
            <ul className="space-y-3">
              {payments.map((payment) => (
                <Payment key={payment.id} payment={payment} />
              ))}
              {waiting.map((contract) => (
                <Waiting
                  key={contract.id}
                  contract={contract}
                  href={clientPage(project.id, `/contract/${contract.id}`)}
                />
              ))}
            </ul>
          ) : (
            <Quiet>Nothing needs your answer right now.</Quiet>
          )}
        </Panel>
      </div>
      <section aria-labelledby="open-tasks" className="mt-5">
        <h2
          id="open-tasks"
          className="mb-3 px-1 text-base font-semibold tracking-[-0.01em]"
        >
          Tasks
          <span className="text-muted-foreground ml-2 text-sm font-normal tabular-nums">
            {tasks.length || null}
          </span>
        </h2>
        {tasks.length ? (
          <ClientTaskTable tasks={tasks} />
        ) : (
          <p
            className={cn(
              PANEL,
              "text-muted-foreground bg-white px-5 py-8 text-center text-sm",
            )}
          >
            Nothing is in progress or in review.
          </p>
        )}
      </section>
      {/* It shows up late, so above the boxes it would push them down. */}
      <div className="mt-5">
        <PushPrompt place="page" />
      </div>
    </div>
  );
}

function Panel({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <section className={cn(PANEL, "min-w-0 rounded-2xl bg-white p-5")}>
      <h2 className="mb-2 text-base font-semibold tracking-[-0.01em]">
        {title}
        {count ? (
          <span className="text-muted-foreground ml-1.5 font-normal tabular-nums">
            {count}
          </span>
        ) : null}
      </h2>
      {children}
    </section>
  );
}

const Quiet = ({ children }: { children: React.ReactNode }) => (
  <p className="text-muted-foreground py-1 text-sm">{children}</p>
);

const DAYS = { today: "Today", tomorrow: "Tomorrow" };

function Meetings({
  meetings: [next, ...later],
  zone,
  showProject,
}: {
  meetings: ClientMeeting[];
  zone: string;
  showProject: boolean;
}) {
  if (!next) return <Quiet>No meeting is planned.</Quiet>;
  const now = new Date();
  const day = (at: string) => {
    const near = relativeDay(at, zone, now);
    return near ? DAYS[near] : formatShortDay(at, zone);
  };
  return (
    <>
      <div className="flex items-start gap-3">
        <span className="bg-brand/12 text-gd-green-deep grid size-9 shrink-0 place-items-center rounded-xl">
          <CalendarClock className="size-4" strokeWidth={1.7} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm">
            You have a meeting with{" "}
            <span className="font-semibold">{next.hostName}</span>
            {showProject ? ` about ${next.projectName}` : ""}
          </p>
          <p className="mt-0.5 text-base font-semibold tabular-nums">
            {Date.parse(next.startsAt) <= now.getTime()
              ? "Now"
              : `${day(next.startsAt)}, ${formatRange(next, zone)}`}
          </p>
          <p className="text-muted-foreground text-[13px]">
            {zoneCity(zone)} time
            {next.title ? `, ${next.title}` : ""}
          </p>
          {next.note ? (
            <p className="text-muted-foreground mt-1.5 text-[13px] whitespace-pre-line">
              {next.note}
            </p>
          ) : null}
        </div>
        {next.link ? (
          <Button asChild variant="outline" className="h-10 shrink-0 md:h-8">
            <a href={next.link} target="_blank" rel="noreferrer">
              <Video />
              Join
            </a>
          </Button>
        ) : null}
      </div>
      {later.length ? (
        <ul className="mt-3 divide-y divide-black/[0.06] border-t border-black/[0.06]">
          {later.slice(0, 4).map((meeting) => (
            <li
              key={meeting.id}
              className="flex justify-between gap-4 py-2 text-sm last:pb-0"
            >
              <span className="min-w-0 truncate">
                {meeting.title || `Meeting with ${meeting.hostName}`}
              </span>
              <span className="text-muted-foreground shrink-0 text-[13px] tabular-nums">
                {day(meeting.startsAt)}, {formatTime(meeting.startsAt, zone)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function Payment({ payment }: { payment: ClientPayment }) {
  return (
    <li className="flex items-start gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-amber-500/15 text-amber-900">
        <Banknote className="size-4" strokeWidth={1.7} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium [overflow-wrap:anywhere]">
          Payment for {payment.title}
        </p>
        <p className="text-muted-foreground text-[13px] tabular-nums">
          {paymentText(payment)}
        </p>
        {payment.note ? (
          <p className="text-muted-foreground mt-1 text-[13px] [overflow-wrap:anywhere] whitespace-pre-line">
            {payment.note}
          </p>
        ) : null}
      </div>
      {payment.invoiceId ? (
        <Button asChild variant="outline" className="h-10 shrink-0 md:h-8">
          <a
            href={`/api/client-files/${payment.invoiceId}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Invoice
          </a>
        </Button>
      ) : null}
    </li>
  );
}

function Waiting({ contract, href }: { contract: ContractRow; href: string }) {
  const by = contract.sentBy ?? "The team";
  const signing = contract.status === "approved";
  return (
    <li className="flex items-center gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-amber-500/15 text-amber-900">
        <FileSignature className="size-4" strokeWidth={1.7} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">
          {signing
            ? "Sign it from the email BoldSign sent you"
            : contract.version === 1 && !contract.round
              ? `${by} sent you a contract`
              : `${by} sent a revision`}
        </p>
        <p className="text-muted-foreground truncate text-[13px]">
          {contract.title}, {revisionLabel(contract)}
        </p>
      </div>
      <Button
        asChild
        variant={signing ? "outline" : "admin-primary"}
        size={signing ? "default" : "admin-sm"}
        className="shrink-0 max-md:h-10"
      >
        <AheadLink href={href}>{signing ? "Open" : "Review"}</AheadLink>
      </Button>
    </li>
  );
}
