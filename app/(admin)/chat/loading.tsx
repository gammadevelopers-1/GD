import { Skeleton } from "@/components/ui/skeleton";
import { FULL_BLEED } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";

export default function ChatLoading() {
  return (
    <div className={cn(FULL_BLEED, "flex flex-col gap-4 p-4 sm:px-6")}>
      <Skeleton className="h-5 w-28" />
      <Skeleton className="mt-6 h-14 w-64 rounded-2xl" />
      <Skeleton className="h-10 w-48 self-end rounded-2xl" />
      <Skeleton className="h-20 w-80 max-w-full rounded-2xl" />
      <Skeleton className="h-10 w-56 self-end rounded-2xl" />
      <Skeleton className="mt-auto h-10 rounded-xl" />
    </div>
  );
}
