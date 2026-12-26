import { Skeleton } from "@/components/ui/skeleton";

export default function ChatLoading() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 p-4 sm:px-6">
      <Skeleton className="h-5 w-28" />
      <Skeleton className="mt-6 h-14 w-64 rounded-2xl" />
      <Skeleton className="h-10 w-48 self-end rounded-2xl" />
      <Skeleton className="h-20 w-80 max-w-full rounded-2xl" />
      <Skeleton className="h-10 w-56 self-end rounded-2xl" />
      <Skeleton className="mt-auto h-10 rounded-xl" />
    </div>
  );
}
