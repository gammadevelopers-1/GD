import { PanelSkeleton, Shimmer } from "@/components/admin/skeletons";

export default function DocumentsLoading() {
  return (
    <div className="mx-auto max-w-6xl" aria-busy role="status">
      <span className="sr-only">Loading documents</span>
      <Shimmer className="mb-6 h-8 w-40 rounded-lg" />
      <Shimmer className="mb-4 h-8 w-80 max-w-full rounded-full" />
      <PanelSkeleton lines={8} />
    </div>
  );
}
