import { FOCUS_RING } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";

export function TagChip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "h-10 max-w-full truncate rounded-full border px-3.5 text-[13px] font-medium transition-colors duration-150 md:h-8 md:px-3",
        on
          ? "border-gd-green/30 bg-gd-green/14 text-gd-green-ink"
          : "text-muted-foreground hover:text-foreground border-black/10 hover:bg-black/[0.04]",
        FOCUS_RING,
      )}
    >
      {children}
    </button>
  );
}
