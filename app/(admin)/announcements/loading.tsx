import { PanelSkeleton, Shimmer } from "@/components/admin/skeletons";

export default function AnnouncementsLoading() {
  return (
    <div className="mx-auto max-w-3xl" aria-busy role="status">
      <span className="sr-only">Loading announcements</span>
      <Shimmer className="mb-6 h-8 w-40 rounded-lg" />
      <PanelSkeleton lines={8} />
    </div>
  );
}
