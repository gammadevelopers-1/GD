import { Shimmer } from "@/components/admin/skeletons";
import { FULL_BLEED, PANEL, RAISED } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";

const TITLES = ["w-56", "w-40", "w-64", "w-48", "w-36", "w-52"];

function Loading({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div aria-busy role="status" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

function TaskRows() {
  return (
    <div className={cn(PANEL, "overflow-hidden bg-white")}>
      <div className="h-10 border-b border-black/[0.07]" />
      {TITLES.map((width) => (
        <div
          key={width}
          className="flex h-13 items-center gap-6 border-b border-black/[0.05] px-4 last:border-0"
        >
          <Shimmer className="h-3 w-9 shrink-0" />
          <Shimmer className={cn("h-3.5", width)} />
          <Shimmer className="ml-auto h-3 w-24 max-sm:hidden" />
          <Shimmer className="h-6 w-20 rounded-full max-sm:hidden" />
        </div>
      ))}
    </div>
  );
}

function FilterRow() {
  return (
    <div className="grid grid-cols-2 gap-2 sm:flex">
      <Shimmer className="col-span-2 h-9 rounded-lg sm:w-32 md:h-8" />
      <Shimmer className="h-9 rounded-lg sm:w-28 md:h-8" />
      <Shimmer className="h-9 rounded-lg sm:w-28 md:h-8" />
    </div>
  );
}

export function ProjectListSkeleton() {
  return (
    <Loading label="Loading projects" className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="font-display text-foreground text-2xl leading-8 font-semibold tracking-[-0.035em]">
          Projects
        </h1>
        <Shimmer className="h-10 w-56 rounded-lg md:h-8" />
      </div>
      <div className={cn(PANEL, "overflow-hidden bg-white")}>
        {TITLES.slice(0, 4).map((width) => (
          <div
            key={width}
            className="flex h-15 items-center gap-3 border-b border-black/[0.05] px-4 last:border-0 sm:px-5"
          >
            <Shimmer className="size-8 rounded-lg" />
            <Shimmer className="h-3.5 w-32" />
            <Shimmer className="ml-auto h-3 w-24" />
          </div>
        ))}
      </div>
    </Loading>
  );
}

export function ProjectSkeleton() {
  return (
    <Loading label="Loading the project" className="space-y-4">
      <div className="flex items-center gap-3">
        <Shimmer className="size-10 rounded-xl sm:size-12" />
        <Shimmer className="h-6 w-44 rounded-lg" />
        <Shimmer className="ml-auto h-10 w-28 rounded-lg md:h-8" />
      </div>
      <FilterRow />
      <Shimmer className="h-10 w-20 rounded-lg opacity-0" />
      <TaskRows />
    </Loading>
  );
}

export function TaskListSkeleton() {
  return (
    <Loading label="Loading tasks" className="space-y-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="font-display text-foreground text-2xl leading-8 font-semibold tracking-[-0.035em]">
          All tasks
        </h1>
        <Shimmer className="h-10 w-56 rounded-lg md:h-8" />
      </div>
      <FilterRow />
      <Shimmer className="h-3 w-24" />
      <TaskRows />
    </Loading>
  );
}

export function TaskSkeleton() {
  return (
    <Loading
      label="Loading the task"
      className={cn(
        FULL_BLEED,
        "flex flex-col gap-3 px-4 pt-2 pb-3 sm:px-6 md:pt-3 lg:px-8 lg:pb-5 xl:px-10",
      )}
    >
      <div className="flex h-9 shrink-0 items-center gap-2.5 md:h-8">
        <Shimmer className="h-full w-28 rounded-lg" />
        <Shimmer className="h-3 w-9" />
      </div>
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(21rem,25rem)] xl:grid-cols-[minmax(0,1fr)_28rem]">
        <div className="flex min-h-0 flex-col gap-4">
          <div className={cn(RAISED, "bg-muted p-5")}>
            <Shimmer className="h-6 w-2/3 rounded-lg" />
            <div className="mt-4 flex flex-wrap gap-2">
              {TITLES.map((width) => (
                <Shimmer key={width} className="h-8 w-24 rounded-lg" />
              ))}
            </div>
            <Shimmer className="mt-5 h-3 w-1/2" />
          </div>
          <div className={cn(RAISED, "flex-1 space-y-4 bg-white p-5")}>
            <Shimmer className="h-4 w-24" />
            <Shimmer className="h-3 w-3/4" />
            <Shimmer className="h-3 w-1/2" />
          </div>
        </div>
        <div
          className={cn(
            RAISED,
            "bg-muted flex flex-col gap-4 p-4 max-lg:hidden",
          )}
        >
          <Shimmer className="h-4 w-16" />
          <Shimmer className="mt-4 h-14 w-56 rounded-2xl" />
          <Shimmer className="h-10 w-44 self-end rounded-2xl" />
          <Shimmer className="mt-auto h-10 rounded-xl" />
        </div>
      </div>
    </Loading>
  );
}
