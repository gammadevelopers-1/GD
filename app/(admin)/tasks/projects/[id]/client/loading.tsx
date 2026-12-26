import { PanelSkeleton, Shimmer } from "@/components/admin/skeletons";

export default function ClientViewLoading() {
  return (
    <div className="mx-auto max-w-6xl" aria-busy role="status">
      <span className="sr-only">Loading the client view</span>
      <Shimmer className="mb-5 h-8 w-64 rounded-lg" />
      <Shimmer className="mb-6 h-8 w-40 rounded-lg" />
      <PanelSkeleton lines={6} />
    </div>
  );
}
