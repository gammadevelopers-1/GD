import { PanelSkeleton, Shimmer } from "@/components/admin/skeletons";

export default function PortfolioItemLoading() {
  return (
    <div className="mx-auto max-w-6xl" aria-busy role="status">
      <span className="sr-only">Loading the project</span>
      <Shimmer className="mb-4 h-8 w-28 rounded-lg" />
      <Shimmer className="mb-6 h-8 w-56 rounded-lg" />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <PanelSkeleton lines={4} />
        <PanelSkeleton lines={8} />
      </div>
    </div>
  );
}
