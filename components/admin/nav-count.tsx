import { cn } from "@/lib/utils";

export function UnreadCount({
  count,
  className,
}: {
  count: number;
  className?: string;
}) {
  if (!count) return null;
  return (
    <span
      className={cn(
        "bg-brand text-gd-ink grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] leading-none font-semibold tabular-nums",
        className,
      )}
    >
      {count > 99 ? "99+" : count}
      <span className="sr-only">
        {count === 1 ? " unread message" : " unread messages"}
      </span>
    </span>
  );
}

export function NavCount({ count }: { count: number }) {
  return (
    <UnreadCount
      count={count}
      className="ml-auto group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:top-0.5 group-data-[collapsible=icon]:right-0.5 group-data-[collapsible=icon]:h-3.5 group-data-[collapsible=icon]:min-w-3.5 group-data-[collapsible=icon]:px-0.5 group-data-[collapsible=icon]:text-[9px]"
    />
  );
}
