import { PanelSkeleton, Shimmer } from "@/components/admin/skeletons";

export default function RuleBookLoading() {
  return (
    <div className="mx-auto max-w-6xl" aria-busy role="status">
      <span className="sr-only">Loading the rule book</span>
      <Shimmer className="mb-6 h-8 w-40 rounded-lg" />
      <PanelSkeleton lines={10} />
    </div>
  );
}
