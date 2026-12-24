import { CardGridSkeleton, Shimmer } from "@/components/admin/skeletons";

export default function PortfolioLoading() {
  return (
    <div className="mx-auto max-w-6xl" aria-busy role="status">
      <span className="sr-only">Loading portfolio</span>
      <Shimmer className="mb-6 h-8 w-40 rounded-lg" />
      <CardGridSkeleton height="h-60" />
    </div>
  );
}
