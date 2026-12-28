"use client";

import { CircleHelp } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { TONE_SOFT, type Tone } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";
import { REVIEW_COST } from "@/lib/work/report";

function scoreTone(score: number | null): Tone {
  if (score === null) return "muted";
  if (score >= 80) return "ok";
  return score >= 50 ? "warning" : "danger";
}

export function Score({ value }: { value: number | null }) {
  return (
    <span
      className={cn(
        "inline-flex min-w-11 justify-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums",
        TONE_SOFT[scoreTone(value)],
      )}
    >
      {value ?? "-"}
    </span>
  );
}

const RULES = [
  "A report has the tasks dated in that week, Monday to Sunday.",
  "Work time is the time a task is In progress. Nights, days off and leaves do not count.",
  "Done within the given hours is 100. Twice the hours is 50.",
  `Each review after the first takes ${REVIEW_COST} off.`,
  "A person's score is the average of their tasks. Tasks with no given hours are left out.",
];

export function HowItWorks() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className="h-10 md:h-8">
          <CircleHelp />
          How it is counted
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={12} className="w-80 p-4">
        <ul className="space-y-2.5 text-[13px] leading-5">
          {RULES.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
