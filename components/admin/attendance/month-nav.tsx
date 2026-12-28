"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { HoverLink } from "@/components/admin/link-wait";
import { Button } from "@/components/ui/button";
import { shiftMonth } from "@/lib/attendance/days";
import { formatDateKey } from "@/lib/booking/schedule";

// The page reads the month from its address, a dialog keeps it itself.
export type MonthStep = { path: string } | { onMonth: (month: string) => void };

export function MonthNav({
  month,
  today,
  step,
}: {
  month: string;
  today: string;
  step: MonthStep;
}) {
  const arrow = (count: number) => {
    const next = shiftMonth(month, count);
    const Icon = count < 0 ? ChevronLeft : ChevronRight;
    const label = count < 0 ? "Month before" : "Month after";
    if (next > today.slice(0, 7)) return <span className="size-10 md:size-8" />;
    return "path" in step ? (
      <Button
        asChild
        variant="outline"
        size="icon"
        className="size-10 md:size-8"
      >
        <HoverLink
          href={`${step.path}?month=${next}`}
          mark={false}
          scroll={false}
          aria-label={label}
        >
          <Icon />
        </HoverLink>
      </Button>
    ) : (
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={label}
        onClick={() => step.onMonth(next)}
        className="size-10 md:size-8"
      >
        <Icon />
      </Button>
    );
  };

  return (
    <div className="flex items-center gap-1">
      {arrow(-1)}
      <h2 className="min-w-32 text-center text-sm font-semibold">
        {formatDateKey(`${month}-01`, { month: "long", year: "numeric" })}
      </h2>
      {arrow(1)}
    </div>
  );
}
