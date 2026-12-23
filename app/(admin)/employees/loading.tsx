import { PanelSkeleton, Shimmer } from "@/components/admin/skeletons";

export default function EmployeesLoading() {
  return (
    <div className="mx-auto max-w-6xl" aria-busy role="status">
      <span className="sr-only">Loading employees</span>
      <Shimmer className="mb-6 h-8 w-40 rounded-lg" />
      <PanelSkeleton lines={8} />
    </div>
  );
}
