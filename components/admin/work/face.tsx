import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

export function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "?"
  );
}

export function Face({
  name,
  linked = true,
  big,
  className,
}: {
  name: string;
  linked?: boolean;
  big?: boolean;
  className?: string;
}) {
  return (
    <Avatar
      size="sm"
      className={cn(
        "after:hidden",
        big ? "size-7" : "size-5",
        !linked && "opacity-60",
        className,
      )}
    >
      <AvatarFallback
        className={cn(
          "bg-secondary text-foreground font-medium",
          big ? "text-[11px]" : "text-[10px]",
          !linked && "border-muted-foreground/40 border border-dashed",
        )}
      >
        {initials(name)}
      </AvatarFallback>
    </Avatar>
  );
}
