import { PageBack } from "@/components/admin/page-back";
import { PanelSkeleton, Shimmer } from "@/components/admin/skeletons";

export default function PerformanceLoading() {
  return (
    <div className="mx-auto max-w-6xl" aria-busy role="status">
      <PageBack href="/performance" label="Performance" />
      <span className="sr-only">Loading the report</span>
      <Shimmer className="mb-6 h-8 w-40 rounded-lg" />
      <PanelSkeleton lines={8} />
    </div>
  );
}
