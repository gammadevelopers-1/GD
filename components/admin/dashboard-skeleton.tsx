import { PanelSkeleton, Shimmer } from "@/components/admin/skeletons";

export function DashboardBodySkeleton() {
  return (
    <div aria-busy role="status">
      <span className="sr-only">Loading dashboard</span>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="bg-gd-panel rounded-2xl border border-black/[0.07] p-4"
          >
            <Shimmer className="h-3 w-20" />
            <Shimmer className="mt-3 h-7 w-12 rounded-lg" />
          </div>
        ))}
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <PanelSkeleton lines={6} />
        <PanelSkeleton lines={4} />
      </div>
    </div>
  );
}
