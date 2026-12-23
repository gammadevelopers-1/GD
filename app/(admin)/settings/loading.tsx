import { Shimmer } from "@/components/admin/skeletons";

export default function SettingsLoading() {
  return (
    <div className="mx-auto max-w-5xl" aria-busy role="status">
      <span className="sr-only">Loading settings</span>
      <Shimmer className="mb-7 h-8 w-32 rounded-lg" />
      <div className="space-y-9">
        {[3, 2, 3].map((count, group) => (
          <div key={group}>
            <Shimmer className="h-4 w-28" />
            <div className="mt-5 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: count }).map((_, index) => (
                <div key={index}>
                  <Shimmer className="h-4 w-24" />
                  <Shimmer className="mt-2.5 h-3 w-52" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
