import { SalesHeading } from "@/components/admin/sales/parts";
import { Skeleton as Grey } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const Skeleton = ({ className, ...props }: React.ComponentProps<"div">) => (
  <Grey className={cn("bg-secondary", className)} {...props} />
);

const ON_GREY = "[&_[data-slot=skeleton]]:bg-border";

const times = (count: number) => Array.from({ length: count }, (_, i) => i);

function Waiting({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div role="status" aria-busy className={className}>
      <span className="sr-only">Loading</span>
      {children}
    </div>
  );
}

const Bar = ({ className }: { className?: string }) => (
  <Skeleton className={cn("h-3.5 rounded-md", className)} />
);

function RowsSkeleton({
  rows = 5,
  className,
}: {
  rows?: number;
  className?: string;
}) {
  return (
    <Waiting className="space-y-2">
      {times(rows).map((row) => (
        <Skeleton key={row} className={cn("h-16 rounded-2xl", className)} />
      ))}
    </Waiting>
  );
}

export function PanelSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className={cn("bg-muted space-y-4 rounded-2xl p-5", ON_GREY)}>
      <Bar className="h-4 w-24" />
      {times(rows).map((row) => (
        <div key={row} className="space-y-2">
          <Bar className="w-3/4" />
          <Bar className="h-3 w-2/5" />
        </div>
      ))}
    </div>
  );
}

export function CampaignsSkeleton() {
  return (
    <div className="mx-auto max-w-6xl">
      <SalesHeading title="Campaigns" />
      <RowsSkeleton className="h-[86px]" />
    </div>
  );
}

export function LeadRowsSkeleton({ rows = 10 }: { rows?: number }) {
  return (
    <Waiting>
      {times(rows).map((row) => (
        <div
          key={row}
          className="flex h-[61px] items-center gap-4 border-b last:border-0"
        >
          <Skeleton className="size-4 shrink-0 rounded-[4px]" />
          <div className="min-w-0 flex-1 space-y-2">
            <Bar className="w-36" />
            <Bar className="h-3 w-52 max-w-full" />
          </div>
          <Bar className="hidden h-5 w-24 md:block lg:mr-20" />
          <Bar className="hidden w-16 md:block lg:mr-24" />
          <Bar className="hidden w-24 md:block" />
        </div>
      ))}
    </Waiting>
  );
}

export function LeadsSkeleton() {
  return (
    <div className="mx-auto max-w-6xl">
      <Skeleton className="mb-2 h-8 w-64 max-w-full" />
      <Bar className="mb-7 w-56" />
      <div className="mb-3 flex flex-wrap gap-1.5">
        {times(5).map((item) => (
          <Skeleton key={item} className="h-9 w-28 md:h-8" />
        ))}
      </div>
      <div className="mb-5 flex flex-wrap gap-2">
        <Skeleton className="h-9 w-56 max-sm:w-full md:h-8" />
        {times(3).map((item) => (
          <Skeleton key={item} className="h-9 w-32 md:h-8" />
        ))}
      </div>
      <LeadRowsSkeleton />
    </div>
  );
}

export function PersonSkeleton() {
  return (
    <Waiting className="mx-auto max-w-6xl">
      <div className="mb-3 flex h-9 items-center justify-end md:h-8">
        <Skeleton className="h-9 w-40 md:h-8" />
      </div>
      <div
        className={cn(
          "bg-muted flex min-h-[158px] flex-wrap items-center justify-between gap-6 rounded-2xl p-6",
          ON_GREY,
        )}
      >
        <div className="space-y-3">
          <Skeleton className="h-8 w-56" />
          <Bar className="w-72 max-w-full" />
          <div className="flex gap-2 pt-1">
            {times(3).map((item) => (
              <Skeleton key={item} className="h-8 w-24" />
            ))}
          </div>
        </div>
        <Skeleton className="h-9 w-56 md:h-8" />
      </div>
      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21.5rem]">
        <div className="h-[60dvh] rounded-2xl border p-6">
          <Bar className="h-4 w-16" />
          <Bar className="mt-8 w-4/5" />
          <Bar className="mt-3 w-3/5" />
          <Bar className="mt-3 w-2/3" />
        </div>
        <div className="space-y-4">
          <PanelSkeleton rows={1} />
          <PanelSkeleton rows={2} />
          <PanelSkeleton rows={4} />
        </div>
      </div>
    </Waiting>
  );
}

export function AlertsSkeleton() {
  return (
    <div className="mx-auto max-w-6xl">
      <SalesHeading title="Alerts" below={"\u00a0"} />
      <AlertsBody />
    </div>
  );
}

export function AlertsBody() {
  return (
    <Waiting className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_21.5rem]">
      <div className="space-y-2">
        <Bar className="mb-4 h-4 w-40" />
        {times(6).map((row) => (
          <Skeleton key={row} className="h-16 rounded-2xl" />
        ))}
      </div>
      <PanelSkeleton rows={4} />
    </Waiting>
  );
}

export function WarmSkeleton() {
  return (
    <div className="mx-auto max-w-6xl">
      <SalesHeading title="Warm leads" />
      <div className="mb-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {times(5).map((item) => (
          <Skeleton key={item} className="h-9 sm:w-32 md:h-8" />
        ))}
      </div>
      <LeadRowsSkeleton />
    </div>
  );
}

export function MeetingsSkeleton() {
  return (
    <div className="mx-auto max-w-6xl">
      <SalesHeading title="Meetings" />
      <Skeleton className="mb-3 h-9 w-96 max-w-full md:h-8" />
      <div className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {times(5).map((item) => (
          <Skeleton key={item} className="h-9 sm:w-32 md:h-8" />
        ))}
      </div>
      <LeadRowsSkeleton />
    </div>
  );
}

export function CalendarSkeleton() {
  return (
    <Waiting className="mx-auto -mb-8 flex h-[calc(100dvh-5rem-var(--notice))] min-h-[32rem] max-w-[1500px] flex-col sm:-mb-10 md:h-[calc(100dvh-5.25rem-var(--notice))]">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Skeleton className="h-9 w-56 md:h-8" />
        <Skeleton className="ml-1 h-9 w-18 md:h-8" />
        <Skeleton className="ml-auto hidden h-9 w-32 md:block md:h-8" />
        <Skeleton className="h-9 w-34 md:h-8" />
      </div>
      <div className="flex min-h-0 flex-1 overflow-hidden rounded-2xl border">
        <div className="w-14 shrink-0" />
        {times(7).map((day) => (
          <div
            key={day}
            className={cn(
              "relative flex-1 border-l pt-3",
              day > 0 && "hidden md:block",
            )}
          >
            <Bar className="mx-auto h-3 w-8" />
            <Skeleton className="mx-auto mt-2 size-9 rounded-full" />
            <DayWait day={day} />
          </div>
        ))}
      </div>
    </Waiting>
  );
}

const BLOCKS = [
  [22, 9],
  [44, 12],
  [30, 9],
  [58, 9],
  [38, 12],
  [26, 9],
  [50, 9],
];

export function DayWait({ day }: { day: number }) {
  const [top, height] = BLOCKS[day % BLOCKS.length];
  return (
    <Skeleton
      className="absolute inset-x-1 rounded-lg"
      style={{ top: `${top}%`, height: `${height}%` }}
    />
  );
}

export function BoardSkeleton() {
  return (
    <Waiting className="flex gap-3 overflow-hidden">
      {times(6).map((column) => (
        <div
          key={column}
          className="bg-muted w-[236px] shrink-0 space-y-2 rounded-2xl p-2"
        >
          <Bar className="mx-2 mt-2 mb-4 w-24" />
          {times(6 - (column % 3)).map((card) => (
            <Skeleton key={card} className="h-[84px] rounded-xl bg-white" />
          ))}
        </div>
      ))}
    </Waiting>
  );
}

export function JobRowsSkeleton() {
  return <RowsSkeleton rows={8} className="h-[74px]" />;
}

export function JobsSkeleton() {
  return (
    <div className="mx-auto max-w-6xl">
      <SalesHeading title="Jobs" />
      <div className="mb-5 flex flex-wrap gap-2">
        <Skeleton className="h-9 w-72 max-sm:w-full md:h-8" />
        <Skeleton className="h-9 w-56 max-sm:w-full md:h-8" />
        {times(2).map((item) => (
          <Skeleton key={item} className="h-9 w-32 md:h-8" />
        ))}
      </div>
      <JobRowsSkeleton />
    </div>
  );
}

export function PipelineSkeleton() {
  return (
    <div>
      <SalesHeading title="Pipeline" />
      <div className="mb-4 flex flex-wrap gap-2">
        <Skeleton className="h-9 w-56 max-sm:w-full md:h-8" />
        {times(3).map((item) => (
          <Skeleton key={item} className="h-9 w-32 md:h-8" />
        ))}
      </div>
      <BoardSkeleton />
    </div>
  );
}

export function ImportSkeleton() {
  return (
    <div className="mx-auto max-w-6xl">
      <SalesHeading title="Import leads" />
      <Waiting>
        <Skeleton className="h-72 rounded-2xl" />
      </Waiting>
    </div>
  );
}

export function DashboardBodySkeleton() {
  return (
    <Waiting className="space-y-8">
      <Skeleton className="h-[84px] rounded-2xl" />
      <div className="space-y-2">
        {times(6).map((row) => (
          <Skeleton key={row} className="h-14 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <PanelSkeleton />
        <PanelSkeleton />
      </div>
    </Waiting>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="mx-auto max-w-6xl">
      <SalesHeading title="Dashboard" />
      <DashboardBodySkeleton />
    </div>
  );
}

export function SettingsSkeleton() {
  return (
    <div className="mx-auto max-w-6xl">
      <SalesHeading title="Sales settings" />
      <Waiting className="max-w-3xl space-y-4">
        <PanelSkeleton rows={4} />
      </Waiting>
    </div>
  );
}
