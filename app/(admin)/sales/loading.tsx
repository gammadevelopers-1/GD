import { PanelSkeleton, Shimmer } from "@/components/admin/skeletons";

export default function SalesLoading() {
  return (
    <div className="mx-auto max-w-[1280px]">
      <Shimmer className="mb-5 h-8 w-44 rounded-lg" />
      <div className="grid gap-4 lg:grid-cols-2">
        <PanelSkeleton lines={6} />
        <PanelSkeleton lines={6} />
      </div>
    </div>
  );
}
