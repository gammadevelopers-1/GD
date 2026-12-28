import { ChevronLeft, ChevronRight } from "lucide-react";
import { HoverLink } from "@/components/admin/link-wait";
import { Button } from "@/components/ui/button";
import { shiftMonth } from "@/lib/attendance/days";
import { formatDateKey } from "@/lib/booking/schedule";

export function MonthNav({
  path,
  month,
  today,
}: {
  path: string;
  month: string;
  today: string;
}) {
  const step = (count: number) => {
    const next = shiftMonth(month, count);
    const shown = next <= today.slice(0, 7);
    const Icon = count < 0 ? ChevronLeft : ChevronRight;
    return shown ? (
      <Button
        asChild
        variant="outline"
        size="icon"
        className="size-10 md:size-8"
      >
        <HoverLink
          href={`${path}?month=${next}`}
          mark={false}
          scroll={false}
          aria-label={count < 0 ? "Month before" : "Month after"}
        >
          <Icon />
        </HoverLink>
      </Button>
    ) : (
      <span className="size-10 md:size-8" />
    );
  };

  return (
    <div className="flex items-center gap-1">
      {step(-1)}
      <h2 className="min-w-32 text-center text-sm font-semibold">
        {formatDateKey(`${month}-01`, { month: "long", year: "numeric" })}
      </h2>
      {step(1)}
    </div>
  );
}
