import { Shimmer } from "@/components/admin/skeletons";

export default function AttendanceLoading() {
  return (
    <div className="mx-auto max-w-5xl" aria-busy role="status">
      <span className="sr-only">Loading attendance</span>
      <Shimmer className="mb-6 h-8 w-40 rounded-lg" />
      <AttendanceSkeleton />
    </div>
  );
}

export function AttendanceSkeleton() {
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Shimmer key={index} className="h-[84px] rounded-2xl" />
        ))}
      </div>
      <Shimmer className="h-96 rounded-[20px]" />
    </>
  );
}
