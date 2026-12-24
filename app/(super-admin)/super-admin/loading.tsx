import { PanelSkeleton, Shimmer } from "@/components/admin/skeletons";

export default function SuperAdminLoading() {
  return (
    <div className="space-y-5" aria-busy role="status">
      <span className="sr-only">Loading</span>
      <Shimmer className="h-8 w-48 rounded-lg" />
      <PanelSkeleton lines={3} />
      <PanelSkeleton lines={6} />
    </div>
  );
}
