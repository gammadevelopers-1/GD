"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

import { HoverLink } from "@/components/admin/link-wait";
import { Weeks } from "@/components/admin/work/date-range";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { shiftDay } from "@/lib/attendance/days";
import { reportHref, weekDays, weekName } from "@/lib/work/report-week";

export function WeekNav({
  week,
  today,
  personId,
}: {
  // Its Monday.
  week: string;
  today: string;
  personId?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [going, start] = useTransition();
  const step = (count: number) => {
    const next = shiftDay(week, count * 7);
    const Icon = count < 0 ? ChevronLeft : ChevronRight;
    return next > today ? (
      <span className="size-10 shrink-0 md:size-8" />
    ) : (
      <Button
        asChild
        variant="outline"
        size="icon"
        className="size-10 md:size-8"
      >
        <HoverLink
          href={reportHref(next, personId)}
          mark={false}
          scroll={false}
          aria-label={count < 0 ? "Week before" : "Week after"}
        >
          <Icon />
        </HoverLink>
      </Button>
    );
  };

  return (
    <div className="flex items-center gap-1.5">
      {step(-1)}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="h-10 min-w-0 flex-1 font-medium tabular-nums md:h-8"
          >
            {going ? <Spinner /> : <CalendarDays />}
            {weekName(week, today)}, {weekDays(week, today)}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" collisionPadding={12} className="w-68 p-2">
          <Weeks
            past
            range={{ from: week, to: shiftDay(week, 6) }}
            today={today}
            onPick={({ from }) => {
              setOpen(false);
              start(() =>
                router.push(reportHref(from, personId), { scroll: false }),
              );
            }}
          />
        </PopoverContent>
      </Popover>
      {step(1)}
    </div>
  );
}
