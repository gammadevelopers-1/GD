"use client";

import { useState, useTransition } from "react";
import { savePeopleSettings } from "@/app/(admin)/employees/actions";
import { WorkDays } from "@/components/admin/employees/work-days";
import { TimePicker } from "@/components/admin/sales/controls";
import { SaveBar } from "@/components/admin/save-bar";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { PANEL } from "@/lib/admin-ui";
import type { PeopleSettings } from "@/lib/attendance/days";
import { cn } from "@/lib/utils";

export function PeopleSettingsForm({ settings }: { settings: PeopleSettings }) {
  const saved = {
    leaves: String(settings.leavesPerYear),
    salaryDay: String(settings.salaryDay ?? ""),
    days: settings.workDays.map(String).sort(),
    starts: settings.dayStarts,
    ends: settings.dayEnds,
  };
  const [values, setValues] = useState(saved);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const changed = JSON.stringify(values) !== JSON.stringify(saved);

  const save = () =>
    start(async () => {
      const result = await savePeopleSettings({
        leavesPerYear: values.leaves.trim() ? Number(values.leaves) : NaN,
        salaryDay: values.salaryDay.trim() ? Number(values.salaryDay) : null,
        workDays: values.days.map(Number),
        dayStarts: values.starts,
        dayEnds: values.ends,
      });
      setProblem(result.status === "error" ? result.message : null);
      if (result.status === "success") toast.success("Saved.");
    });

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (changed && !saving) save();
      }}
    >
      <div className={cn(PANEL, "grid gap-4 p-5 sm:grid-cols-2")}>
        <label className="block space-y-1.5">
          <span className="text-[13px] font-medium">Leaves per year</span>
          <Input
            variant="admin"
            inputMode="numeric"
            value={values.leaves}
            onChange={(event) =>
              setValues({ ...values, leaves: event.target.value })
            }
            className="h-10 tabular-nums md:h-8"
          />
        </label>
        <label className="block space-y-1.5">
          <span className="text-[13px] font-medium">
            Salary date (day of the month)
          </span>
          <Input
            variant="admin"
            inputMode="numeric"
            placeholder="1 to 31"
            value={values.salaryDay}
            onChange={(event) =>
              setValues({ ...values, salaryDay: event.target.value })
            }
            className="h-10 tabular-nums md:h-8"
          />
        </label>
        <div className="space-y-1.5 sm:col-span-2">
          <span className="block text-[13px] font-medium">Working days</span>
          <WorkDays
            value={values.days}
            onChange={(days) => setValues({ ...values, days })}
          />
        </div>
        <div className="space-y-1.5">
          <span className="block text-[13px] font-medium">Day starts</span>
          <TimePicker
            label="Day starts"
            value={values.starts}
            onChange={(starts) => setValues({ ...values, starts })}
          />
        </div>
        <div className="space-y-1.5">
          <span className="block text-[13px] font-medium">Day ends</span>
          <TimePicker
            label="Day ends"
            value={values.ends}
            onChange={(ends) => setValues({ ...values, ends })}
          />
        </div>
      </div>
      <button type="submit" hidden />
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
    </form>
  );
}
