import { Shimmer } from "@/components/admin/skeletons";

export default function PlanningLoading() {
  return (
    <div className="mx-auto max-w-6xl" aria-busy role="status">
      <span className="sr-only">Loading planning</span>
      <Shimmer className="mb-6 h-8 w-40 rounded-lg" />
      <div className="flex gap-3 overflow-hidden" aria-hidden>
        {Array.from({ length: 5 }, (_, index) => (
          <Shimmer
            key={index}
            className="h-[calc(100dvh-11rem-var(--notice))] min-w-56 flex-1 rounded-2xl"
          />
        ))}
      </div>
    </div>
  );
}
