import { PanelSkeleton, Shimmer } from "@/components/admin/skeletons";

export default function EmployeeLoading() {
  return (
    <div className="mx-auto max-w-6xl" aria-busy role="status">
      <span className="sr-only">Loading the employee</span>
      <Shimmer className="mb-6 h-12 w-64 rounded-lg" />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <PanelSkeleton lines={6} />
        <PanelSkeleton lines={4} />
      </div>
    </div>
  );
}
