import { Skeleton } from "@/components/ui/skeleton";

export default function ChatLoading() {
  return (
    <Skeleton className="h-[calc(100dvh-3.5rem)] rounded-2xl max-sm:-mx-4 max-sm:-mt-2 max-sm:-mb-8 max-sm:rounded-none sm:h-[calc(100dvh-6.5rem)] lg:h-[calc(100dvh-6.75rem)]" />
  );
}
