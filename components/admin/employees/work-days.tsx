"use client";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { WEEK_DAYS } from "@/lib/attendance/days";

export function WorkDays({
  value,
  onChange,
}: {
  value: string[];
  onChange: (days: string[]) => void;
}) {
  return (
    <ToggleGroup
      type="multiple"
      aria-label="Working days"
      value={value}
      onValueChange={(days) => onChange([...days].sort())}
      className="grid w-full max-w-md grid-cols-7 gap-1"
    >
      {WEEK_DAYS.map((name, index) => (
        <ToggleGroupItem
          key={name}
          value={String(index + 1)}
          className="data-[state=on]:bg-gd-green/20 data-[state=on]:text-gd-green-ink h-10 min-w-0 rounded-lg border border-black/[0.09] px-0 text-[13px] md:h-8"
        >
          {name}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
