import { PanelSkeleton, Shimmer } from "@/components/admin/skeletons";

export default function FinancesLoading() {
  return (
    <div className="mx-auto max-w-6xl" aria-busy role="status">
      <span className="sr-only">Loading finances</span>
      <Shimmer className="mb-6 h-8 w-40 rounded-lg" />
      <PanelSkeleton lines={2} />
      <Shimmer className="my-5 h-8 w-48 rounded-lg" />
      <PanelSkeleton lines={6} />
    </div>
  );
}
