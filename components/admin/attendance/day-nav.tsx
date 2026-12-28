"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

import { HoverLink } from "@/components/admin/link-wait";
import { parseDate, serialiseDate } from "@/components/common/form-date-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { shiftDay } from "@/lib/attendance/days";
import { formatDateKey } from "@/lib/booking/schedule";

export function DayNav({
  path,
  day,
  today,
}: {
  path: string;
  day: string;
  today: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [going, start] = useTransition();
  const hrefOf = (next: string) =>
    next === today ? path : `${path}?day=${next}`;
  const step = (count: number) => {
    const Icon = count < 0 ? ChevronLeft : ChevronRight;
    const next = shiftDay(day, count);
    const label = count < 0 ? "Day before" : "Day after";
    return next > today ? null : (
      <Button
        asChild
        variant="outline"
        size="icon"
        className="size-10 md:size-8"
      >
        <HoverLink
          href={hrefOf(next)}
          mark={false}
          scroll={false}
          aria-label={label}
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
            className="h-10 min-w-0 font-medium tabular-nums max-sm:flex-1 md:h-8"
          >
            {going ? <Spinner /> : <CalendarDays />}
            {day === today ? "Today, " : ""}
            {formatDateKey(day, {
              weekday: day === today ? undefined : "long",
              day: "numeric",
              month: "long",
              year:
                day.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
            })}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          collisionPadding={12}
          className="w-auto p-0"
        >
          <Calendar
            mode="single"
            required
            selected={parseDate(day)}
            defaultMonth={parseDate(day)}
            disabled={{ after: parseDate(today)! }}
            onSelect={(date) => {
              setOpen(false);
              start(() =>
                router.push(hrefOf(serialiseDate(date)), { scroll: false }),
              );
            }}
          />
        </PopoverContent>
      </Popover>
      {step(1)}
      {day === today ? null : (
        <Button asChild variant="outline" className="h-10 md:h-8">
          <HoverLink href={path} mark={false} scroll={false}>
            Today
          </HoverLink>
        </Button>
      )}
    </div>
  );
}
