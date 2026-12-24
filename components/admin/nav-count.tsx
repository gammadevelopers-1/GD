export function NavCount({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span className="bg-brand text-gd-ink ml-auto grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] leading-none font-semibold tabular-nums group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:top-0.5 group-data-[collapsible=icon]:right-0.5 group-data-[collapsible=icon]:h-3.5 group-data-[collapsible=icon]:min-w-3.5 group-data-[collapsible=icon]:px-0.5 group-data-[collapsible=icon]:text-[9px]">
      {count > 99 ? "99+" : count}
      <span className="sr-only"> unread messages</span>
    </span>
  );
}
