import { PanelSkeleton, Shimmer } from "@/components/admin/skeletons";

export default function ProfileLoading() {
  return (
    <div className="mx-auto max-w-2xl space-y-4" aria-busy role="status">
      <span className="sr-only">Loading profile</span>
      <Shimmer className="mb-6 h-8 w-28 rounded-lg" />
      <div className="flex items-center gap-5 pb-3">
        <Shimmer className="size-28 rounded-full" />
        <Shimmer className="h-6 w-44 rounded-lg" />
      </div>
      <PanelSkeleton lines={3} />
      <PanelSkeleton lines={2} />
    </div>
  );
}
