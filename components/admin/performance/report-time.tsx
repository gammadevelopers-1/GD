"use client";

import { useState, useTransition } from "react";

import { saveReportTime } from "@/app/(admin)/performance/actions";
import { TimePicker } from "@/components/admin/sales/controls";
import { SaveBar } from "@/components/admin/save-bar";
import { FormSelect } from "@/components/common/form-select";
import { toast } from "@/components/ui/sonner";
import { INPUT, PANEL } from "@/lib/admin-ui";
import { formatDateKey } from "@/lib/booking/schedule";
import { clockLabel } from "@/lib/sales/week";
import { cn } from "@/lib/utils";
import {
  REPORT_DAYS,
  reportWeeks,
  weekDays,
  type ReportTime,
} from "@/lib/work/report-week";

// The day and time the weekly report goes out to everyone.
export function ReportTimeForm({
  saved,
  today,
}: {
  saved: ReportTime;
  today: string;
}) {
  const [values, setValues] = useState(saved);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const changed = values.day !== saved.day || values.time !== saved.time;
  const { next } = reportWeeks(values);

  const save = () =>
    start(async () => {
      const result = await saveReportTime(values);
      setProblem(result.status === "error" ? result.message : null);
      if (result.status === "success") toast.success("Saved.");
    });

  return (
    <>
      <div className={cn(PANEL, "grid gap-4 p-5 sm:grid-cols-2")}>
        <div className="space-y-1.5">
          <span className="block text-[13px] font-medium">Day</span>
          <FormSelect
            ariaLabel="Day"
            value={String(values.day)}
            onValueChange={(day) => setValues({ ...values, day: Number(day) })}
            triggerClassName={cn(INPUT, "h-10! md:h-8!")}
            options={REPORT_DAYS.map((label, index) => ({
              value: String(index + 1),
              label,
            }))}
          />
        </div>
        <div className="space-y-1.5">
          <span className="block text-[13px] font-medium">Time</span>
          <TimePicker
            label="Time"
            value={values.time}
            onChange={(time) => setValues({ ...values, time })}
          />
        </div>
        <p
          className="text-muted-foreground text-[13px] tabular-nums sm:col-span-2"
          suppressHydrationWarning
        >
          Next report: {formatDateKey(next.day, { weekday: "long" })},{" "}
          {formatDateKey(next.day, { day: "numeric", month: "long" })} at{" "}
          {clockLabel(values.time)}, for {weekDays(next.week, today)}.
        </p>
      </div>
      <SaveBar
        show={changed}
        saving={saving}
        error={problem}
        onSave={save}
        onReset={() => {
          setValues(saved);
          setProblem(null);
        }}
      />
    </>
  );
}
