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
      className="flex-wrap justify-start gap-1.5"
    >
      {WEEK_DAYS.map((name, index) => (
        <ToggleGroupItem
          key={name}
          value={String(index + 1)}
          className="data-[state=on]:bg-gd-green/20 data-[state=on]:text-gd-green-ink h-10 rounded-lg border border-black/[0.09] px-3 text-[13px] md:h-8"
        >
          {name}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
