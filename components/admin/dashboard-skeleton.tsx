import { PanelSkeleton } from "@/components/admin/skeletons";

export function DashboardBodySkeleton() {
  return (
    <div aria-busy role="status" className="space-y-5">
      <span className="sr-only">Loading dashboard</span>
      <PanelSkeleton lines={2} />
      <div className="grid gap-5 lg:grid-cols-2">
        <PanelSkeleton lines={6} />
        <PanelSkeleton lines={6} />
      </div>
    </div>
  );
}
