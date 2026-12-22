import { Skeleton } from "@/components/ui/skeleton";

export default function ChatLoading() {
  return (
    <Skeleton className="h-[calc(100dvh-6rem)] rounded-2xl sm:h-[calc(100dvh-6.5rem)] lg:h-[calc(100dvh-6.75rem)]" />
  );
}
