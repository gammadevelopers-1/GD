import { DashboardBodySkeleton } from "@/components/admin/dashboard-skeleton";
import { Shimmer } from "@/components/admin/skeletons";

export default function DashboardLoading() {
  return (
    <div className="mx-auto max-w-6xl">
      <Shimmer className="mb-6 h-8 w-64 rounded-lg" />
      <DashboardBodySkeleton />
    </div>
  );
}
