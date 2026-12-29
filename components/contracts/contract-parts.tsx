import type { LucideIcon } from "lucide-react";
import {
  BadgeCheck,
  Check,
  Eye,
  FileDown,
  MessageSquareText,
  Send,
  ShieldCheck,
  Upload,
} from "lucide-react";
import Link from "next/link";

import { ToneBadge } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import { FOCUS_RING, PANEL, TONE_SOFT } from "@/lib/admin-ui";
import { zoneCity } from "@/lib/booking/schedule";
import {
  contractState,
  contractTime,
  deviceName,
  onlyFiles,
  revisionLabel,
  type Contract,
  type ContractEvent,
  type ContractEventKind,
  type Revision,
} from "@/lib/contracts/contract";
import { cn } from "@/lib/utils";

const sideOf = (contract: Contract) => (contract.team ? "team" : "client");

const asker = (revision: Revision, contract: Contract) =>
  revision.cameFrom === "team"
    ? "Changed by the team"
    : contract.team
      ? "The client asked for this"
      : "You asked for this";

export function StateBadge({
  revision,
  side,
}: {
  revision: Pick<Revision, "status" | "signState">;
  side: "team" | "client";
}) {
  const { label, tone } = contractState(revision, side);
  return <ToneBadge tone={tone}>{label}</ToneBadge>;
}

export function SideBox({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn(PANEL, "min-w-0 rounded-2xl bg-white p-4")}>
      <h2 className="mb-2 text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

// Every version, the newest first.
export function VersionList({
  contract,
  shown,
  href,
  zone,
}: {
  contract: Contract;
  shown: string;
  href: string;
  zone: string;
}) {
  const newest = contract.revisions.at(-1);
  return (
    <SideBox title="Versions">
      <ol className="-mx-2 space-y-0.5">
        {contract.revisions.toReversed().map((item) => (
          <li key={item.id}>
            <Link
              href={item === newest ? href : `${href}?v=${item.id}`}
              scroll={false}
              aria-current={item.id === shown ? "page" : undefined}
              className={cn(
                "block rounded-lg px-2 py-2 transition-colors hover:bg-black/[0.04]",
                item.id === shown && "bg-black/[0.05]",
                FOCUS_RING,
              )}
            >
              <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <span className="text-sm font-semibold tabular-nums">
                  {revisionLabel(item)}
                </span>
                <StateBadge revision={item} side={sideOf(contract)} />
              </span>
              <span className="text-muted-foreground mt-0.5 block text-xs tabular-nums">
                {item.sentAt
                  ? `${item.sentBy ?? "Team"}, ${contractTime(item.sentAt, zone)}`
                  : onlyFiles(item)
                    ? `${item.createdBy}, ${contractTime(item.createdAt, zone)}`
                    : `${item.createdBy}, not sent yet`}
              </span>
              {item.round || item.version > 1 ? (
                <span className="text-muted-foreground mt-0.5 line-clamp-2 block text-xs [overflow-wrap:anywhere]">
                  {asker(item, contract)}
                  {item.reason ? `: ${item.reason}` : ""}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ol>
    </SideBox>
  );
}

const EVENTS: Record<
  ContractEventKind,
  { icon: LucideIcon; says: (event: ContractEvent, label: string) => string }
> = {
  sent: { icon: Send, says: (e, label) => `${e.actor} sent ${label}` },
  opened: { icon: Eye, says: (e, label) => `${e.actor} opened ${label}` },
  changes: {
    icon: MessageSquareText,
    says: (e, label) => `${e.actor} asked for changes in ${label}`,
  },
  approved: { icon: Check, says: (e, label) => `${e.actor} approved ${label}` },
  signed: {
    icon: BadgeCheck,
    says: (e, label) => `${e.actor} uploaded the signed ${label}`,
  },
  files: {
    icon: Upload,
    says: (e, label) => `${e.actor} updated the signed files of ${label}`,
  },
};

export function ContractHistory({
  contract,
  zone,
}: {
  contract: Contract;
  zone: string;
}) {
  if (!contract.events.length) return null;
  const labels = new Map(
    contract.revisions.map((item) => [item.id, revisionLabel(item)]),
  );
  return (
    <SideBox title="History">
      <ol className="space-y-3">
        {contract.events.map((event) => {
          const { icon: Icon, says } = EVENTS[event.kind];
          return (
            <li key={event.id} className="flex gap-2.5 text-[13px] leading-5">
              <Icon
                className="text-muted-foreground mt-0.5 size-3.5 shrink-0"
                strokeWidth={1.8}
              />
              <div className="min-w-0">
                <p className="[overflow-wrap:anywhere]">
                  {says(event, labels.get(event.revisionId ?? "") ?? "it")}
                </p>
                {event.note ? (
                  <p className="text-muted-foreground line-clamp-4 [overflow-wrap:anywhere] whitespace-pre-line">
                    {event.note}
                  </p>
                ) : null}
                <time
                  dateTime={event.at}
                  className="text-muted-foreground block text-xs tabular-nums"
                >
                  {contractTime(event.at, zone)}
                </time>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="text-muted-foreground mt-3 text-xs">
        {zoneCity(zone)} time
      </p>
    </SideBox>
  );
}

// Who approved it, when and from which device.
export function ApprovalRecord({
  revision,
  zone,
}: {
  revision: Revision;
  zone: string;
}) {
  if (revision.status !== "approved" || !revision.answeredAt) return null;
  const { device } = revision;
  const facts = [
    ["Approved by", revision.answeredBy],
    ["Email", revision.answeredEmail],
    ["When", contractTime(revision.answeredAt, zone)],
    ["Device", device?.browser ? deviceName(device.browser) : null],
    ["Screen", device?.screen],
    ["IP address", device?.address],
    ["Time zone", device?.timezone],
    ["Language", device?.language],
    ["Fingerprint", revision.docHash],
  ].filter((fact): fact is [string, string] => Boolean(fact[1]));
  return (
    <SideBox title="Approval">
      <dl className="space-y-1.5 text-[13px] leading-5">
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt className="text-muted-foreground text-xs">{name}</dt>
            <dd
              className={cn(
                "[overflow-wrap:anywhere]",
                name === "Fingerprint" && "font-mono text-xs",
              )}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </SideBox>
  );
}

export function ContractFiles({ revision }: { revision: Revision }) {
  const link = `/api/contracts/${revision.id}`;
  return (
    <>
      {onlyFiles(revision) ? null : (
        <Button asChild variant="outline" className="h-10 md:h-8">
          <a href={`${link}/pdf`} target="_blank" rel="noopener">
            <FileDown />
            PDF
          </a>
        </Button>
      )}
      {revision.hasSignedFile ? (
        <Button asChild variant="outline" className="h-10 md:h-8">
          <a href={`${link}/signed`} target="_blank" rel="noopener">
            <BadgeCheck />
            Signed copy
          </a>
        </Button>
      ) : null}
      {revision.hasEvidence ? (
        <Button asChild variant="outline" className="h-10 md:h-8">
          <a href={`${link}/evidence`} target="_blank" rel="noopener">
            <ShieldCheck />
            Evidence
          </a>
        </Button>
      ) : null}
    </>
  );
}

export function NoteBox({
  title,
  tone,
  children,
  action,
}: {
  title: string;
  tone: keyof typeof TONE_SOFT;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm",
        TONE_SOFT[tone],
      )}
    >
      <div className="min-w-0 flex-1 basis-64">
        <p className="font-semibold">{title}</p>
        {children ? (
          <div className="text-foreground mt-0.5 [overflow-wrap:anywhere] whitespace-pre-line">
            {children}
          </div>
        ) : null}
      </div>
      {action}
    </div>
  );
}

export function ReasonBox({
  revision,
  contract,
}: {
  revision: Revision;
  contract: Contract;
}) {
  if (!revision.reason || (revision.version === 1 && !revision.round))
    return null;
  return (
    <NoteBox title={asker(revision, contract)} tone="muted">
      {revision.reason}
    </NoteBox>
  );
}

export function ContractHeading({
  title,
  revision,
  side,
  children,
}: {
  title: React.ReactNode;
  revision: Revision;
  side: "team" | "client";
  children: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1 basis-72">
        <h1 className="font-display text-foreground text-2xl leading-8 font-semibold tracking-[-0.035em] [overflow-wrap:anywhere]">
          {title}
        </h1>
        <p className="mt-1 flex items-center gap-2 text-sm font-medium tabular-nums">
          {revisionLabel(revision)}
          <StateBadge revision={revision} side={side} />
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export function ContractColumns({
  side,
  children,
}: {
  side: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0 space-y-4">{children}</div>
      <aside className="min-w-0 space-y-4">{side}</aside>
    </div>
  );
}
