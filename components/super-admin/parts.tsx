import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TONE_SOFT, type Tone } from "@/lib/admin-ui";
import { phaseOf, type Meeting } from "@/lib/booking/types";
import { cn } from "@/lib/utils";

export function Field({
  label,
  htmlFor,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <label
        htmlFor={htmlFor}
        className="mb-1.5 block text-[12px] font-medium text-black/65"
      >
        {label}
      </label>
      {children}
    </div>
  );
}

export function PanelTitle({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex min-h-8 flex-wrap items-center justify-between gap-3">
      <h2 className="text-[15px] font-semibold tracking-[-0.02em]">{title}</h2>
      {children}
    </div>
  );
}

export function MonoLabel({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "font-mono text-[10px] tracking-[0.14em] text-black/50 uppercase",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Pill({
  tone,
  children,
}: {
  tone: Tone;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        TONE_SOFT[tone],
      )}
    >
      {children}
    </span>
  );
}

export function MeetingStatusPill({
  meeting,
  now,
}: {
  meeting: Pick<Meeting, "status" | "startsAt" | "endsAt">;
  now: number;
}) {
  const phase = phaseOf(meeting, now);
  if (phase === "cancelled") return <Pill tone="danger">Cancelled</Pill>;
  if (meeting.status === "no_show") return <Pill tone="warning">No show</Pill>;
  if (phase === "live") return <Pill tone="ok">Happening now</Pill>;
  if (phase === "past") return <Pill tone="muted">Happened</Pill>;
  return <Pill tone="info">Booked</Pill>;
}

function showActiveTab(list: HTMLDivElement | null) {
  const active = list?.querySelector<HTMLElement>('[data-state="active"]');
  if (!list || !active) return;
  list.scrollLeft =
    active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2;
}

export function TabBar({
  label,
  tabs,
}: {
  label: string;
  tabs: { value: string; label: string; count?: number }[];
}) {
  return (
    <TabsList
      ref={showActiveTab}
      variant="line"
      aria-label={label}
      className="flex h-auto w-full justify-start gap-1 overflow-x-auto border-b border-black/[0.08] p-0"
    >
      {tabs.map((tab) => (
        <TabsTrigger
          key={tab.value}
          value={tab.value}
          className="data-[state=active]:border-gd-green-edge h-10 flex-none rounded-none border-0 border-b-2 border-transparent px-3 text-[13px] font-medium text-black/55 after:hidden hover:text-black data-[state=active]:font-semibold data-[state=active]:text-black md:h-8"
        >
          {tab.label}
          {tab.count !== undefined ? (
            <span className="rounded-full bg-black/[0.06] px-1.5 py-px font-mono text-[10px] text-black/60 tabular-nums">
              {tab.count}
            </span>
          ) : null}
        </TabsTrigger>
      ))}
    </TabsList>
  );
}

export function CalendarMissing() {
  return (
    <div className="rounded-[20px] border border-amber-700/30 bg-amber-500/10 p-5">
      <p className="text-[14px] font-semibold text-amber-900">
        The calendar could not be loaded
      </p>
      <p className="mt-1.5 max-w-prose text-[13px] leading-6 text-amber-900">
        Run the migration 202612120001_meeting_booking.sql on the database, then
        check the Supabase keys.
      </p>
    </div>
  );
}
