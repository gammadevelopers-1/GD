"use client";

import { useState, useTransition } from "react";
import { savePeopleSettings } from "@/app/(admin)/employees/actions";
import { SaveBar } from "@/components/admin/save-bar";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PANEL } from "@/lib/admin-ui";
import { WEEK_DAYS, type PeopleSettings } from "@/lib/attendance/days";
import { cn } from "@/lib/utils";

export function PeopleSettingsForm({ settings }: { settings: PeopleSettings }) {
  const saved = {
    leaves: String(settings.leavesPerYear),
    salaryDay: String(settings.salaryDay ?? ""),
    days: settings.workDays.map(String).sort(),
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
          <ToggleGroup
            type="multiple"
            aria-label="Working days"
            value={values.days}
            onValueChange={(days) =>
              setValues({ ...values, days: [...days].sort() })
            }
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
