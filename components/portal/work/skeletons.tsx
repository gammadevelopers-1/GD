import { PanelSkeleton, Shimmer } from "@/components/admin/skeletons";
import { PANEL } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";

function Loading({
  label,
  heading,
  children,
}: {
  label: string;
  heading?: string;
  children: React.ReactNode;
}) {
  return (
    <div aria-busy role="status" className="mx-auto max-w-6xl">
      <span className="sr-only">{label}</span>
      {heading ? (
        <h1 className="font-display text-foreground mb-5 text-2xl leading-8 font-semibold tracking-[-0.035em]">
          {heading}
        </h1>
      ) : (
        <Shimmer className="mb-6 h-8 w-56 rounded-lg" />
      )}
      {children}
    </div>
  );
}

export const ClientDashboardSkeleton = () => (
  <Loading label="Loading dashboard">
    <div className="grid gap-5 lg:grid-cols-2">
      {[2, 2, 4, 4].map((lines, index) => (
        <PanelSkeleton key={index} lines={lines} />
      ))}
    </div>
  </Loading>
);

export const RowsSkeleton = ({ heading }: { heading: string }) => (
  <Loading label={`Loading ${heading.toLowerCase()}`} heading={heading}>
    <div className={cn(PANEL, "overflow-hidden rounded-2xl bg-white")}>
      {["w-56", "w-40", "w-64", "w-48"].map((width) => (
        <div
          key={width}
          className="flex h-14 items-center gap-4 border-b border-black/[0.05] px-5 last:border-0"
        >
          <Shimmer className={cn("h-3.5", width)} />
          <Shimmer className="ml-auto h-5 w-20 rounded-full" />
        </div>
      ))}
    </div>
  </Loading>
);

export const ContractSkeleton = () => (
  <Loading label="Loading contract">
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <PanelSkeleton lines={14} />
      <PanelSkeleton lines={6} />
    </div>
  </Loading>
);

export const RoomSkeleton = () => (
  <div aria-busy role="status" className="flex flex-1 flex-col gap-4 p-5">
    <span className="sr-only">Loading chat</span>
    {["w-2/5", "w-1/2", "w-1/3"].map((width) => (
      <Shimmer key={width} className={cn("h-12 rounded-2xl", width)} />
    ))}
  </div>
);
