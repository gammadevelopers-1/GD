import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
  photo,
  online,
  linked = true,
  big,
  className,
}: {
  name: string;
  photo?: string | null;
  online?: boolean;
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
      {photo ? <AvatarImage src={photo} alt="" /> : null}
      <AvatarFallback
        className={cn(
          "bg-secondary text-foreground font-medium",
          big ? "text-[11px]" : "text-[10px]",
          !linked && "border-muted-foreground/40 border border-dashed",
        )}
      >
        {initials(name)}
      </AvatarFallback>
      {online ? (
        <span
          role="img"
          aria-label="Online"
          className="bg-gd-green ring-background absolute -right-px -bottom-px size-2 rounded-full ring-2"
        />
      ) : null}
    </Avatar>
  );
}
