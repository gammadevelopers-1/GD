"use client";

import { useState, useTransition } from "react";
import { saveEmployee } from "@/app/(admin)/employees/actions";
import { WorkDays } from "@/components/admin/employees/work-days";
import { TimePicker } from "@/components/admin/sales/controls";
import { SaveBar } from "@/components/admin/save-bar";
import { FormDatePicker } from "@/components/common/form-date-picker";
import { AmountInput } from "@/components/admin/company/amount-input";
import { Input } from "@/components/ui/input";
import { typedAmount } from "@/lib/company/money";
import { toast } from "@/components/ui/sonner";
import { Switch } from "@/components/ui/switch";
import type { EmployeeDetail } from "@/data/employees";
import { INPUT, PANEL } from "@/lib/admin-ui";
import {
  checkEmployee,
  EMPLOYEE_FIELDS,
  type EmployeeErrors,
  type EmployeeField,
  type EmployeeRecord,
  type EmployeeValues,
} from "@/lib/team/employee";
import { cn } from "@/lib/utils";

const CONTROL = "h-10 md:h-8";

const asText = (record: EmployeeRecord) =>
  Object.fromEntries(
    EMPLOYEE_FIELDS.map((name) => {
      const text = String(record[name] ?? "");
      return [name, name === "salaryAmount" ? typedAmount(text) : text];
    }),
  ) as EmployeeValues;

export function EmployeeForm({
  employee,
  usualLeaves,
  teamDays,
  salary,
  files,
}: {
  employee: EmployeeDetail;
  usualLeaves: number;
  teamDays: number[];
  // In the title of the salary box.
  salary: React.ReactNode;
  // Above the attendance box.
  files: React.ReactNode;
}) {
  const saved = asText(employee.record);
  const [values, setValues] = useState(saved);
  const [keeps, setKeeps] = useState(employee.keepsAttendance);
  const usualDays = teamDays.map(String).sort();
  const savedDays = employee.workDays?.map(String).sort() ?? usualDays;
  const [days, setDays] = useState(savedDays);
  const [errors, setErrors] = useState<EmployeeErrors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const changed =
    keeps !== employee.keepsAttendance ||
    days.join() !== savedDays.join() ||
    EMPLOYEE_FIELDS.some((name) => values[name].trim() !== saved[name]);

  const change = (name: EmployeeField, value: string) => {
    setValues({ ...values, [name]: value });
    setErrors({ ...errors, [name]: undefined });
  };

  const save = () => {
    const { errors: found, record } = checkEmployee(employee.role, values);
    setErrors(found);
    setProblem(null);
    if (Object.keys(found).length) return;
    start(async () => {
      const result = await saveEmployee(
        employee.id,
        values,
        keeps,
        // The team's own days are saved as empty, so this person follows the team.
        days.join() === usualDays.join() ? null : days.map(Number),
      );
      setErrors(result.errors ?? {});
      if (result.status !== "success") return setProblem(result.message);
      setValues(asText(record));
      toast.success("Saved.");
    });
  };

  const input = (
    name: EmployeeField,
    label: string,
    props: React.ComponentProps<typeof Input> = {},
  ) => (
    <Field label={label} error={errors[name]}>
      <Input
        variant="admin"
        name={name}
        autoComplete="off"
        value={values[name]}
        aria-invalid={Boolean(errors[name])}
        onChange={(event) => change(name, event.target.value)}
        {...props}
        className={cn(CONTROL, "tabular-nums")}
      />
    </Field>
  );

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (changed && !saving) save();
      }}
    >
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Group title="Details">
            {input("jobTitle", "Job title")}
            {input("phone", "Phone", {
              type: "tel",
              placeholder: "+92 300 0000000",
            })}
            {input("cnic", "CNIC number", {
              inputMode: "numeric",
              placeholder: "00000-0000000-0",
            })}
            <Field label="Joining date" error={errors.startDate}>
              <FormDatePicker
                name="startDate"
                ariaLabel="Joining date"
                value={values.startDate}
                onValueChange={(value) => change("startDate", value)}
                triggerClassName={cn(INPUT, CONTROL)}
              />
            </Field>
          </Group>

          <Group title="Salary and bank" side={salary}>
            <Field label="Salary per month (PKR)" error={errors.salaryAmount}>
              <AmountInput
                variant="admin"
                name="salaryAmount"
                value={values.salaryAmount}
                aria-invalid={Boolean(errors.salaryAmount)}
                onChange={(value) => change("salaryAmount", value)}
                className={cn(CONTROL, "tabular-nums")}
              />
            </Field>
            {input("bankName", "Bank")}
            {input("bankAccountTitle", "Name on the account")}
            {input("bankAccountNumber", "Account number or IBAN")}
          </Group>
        </div>
        <div className="space-y-5">
          {files}
          <Group
            title="Attendance"
            side={
              <label className="flex min-h-10 items-center gap-2.5 text-[13px] md:min-h-8">
                Has to mark attendance
                <Switch checked={keeps} onCheckedChange={setKeeps} />
              </label>
            }
          >
            {keeps ? (
              <>
                {input("leavesPerYear", "Leaves per year", {
                  inputMode: "numeric",
                  placeholder: String(usualLeaves),
                })}
                <div className="min-w-0 space-y-1.5">
                  <span className="block text-[13px] font-medium">
                    Available from
                  </span>
                  <TimePicker
                    label="Available from"
                    empty="Not set"
                    value={values.availableFrom}
                    onChange={(value) => change("availableFrom", value)}
                  />
                  {errors.availableFrom ? (
                    <span className="text-destructive block text-[13px]">
                      {errors.availableFrom}
                    </span>
                  ) : null}
                </div>
                <div className="col-span-full space-y-1.5">
                  <span className="block text-[13px] font-medium">
                    Working days
                  </span>
                  <WorkDays value={days} onChange={setDays} />
                </div>
              </>
            ) : null}
          </Group>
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
          setKeeps(employee.keepsAttendance);
          setDays(savedDays);
          setErrors({});
          setProblem(null);
        }}
      />
    </form>
  );
}

function Group({
  title,
  side,
  children,
}: {
  title: string;
  side?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className={cn(PANEL, "p-5")}>
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 className="text-sm font-semibold">{title}</h2>
        {side}
      </div>
      {children ? (
        <div className="mt-3 grid gap-4 sm:grid-cols-2">{children}</div>
      ) : null}
    </section>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block min-w-0 space-y-1.5">
      <span className="block text-[13px] font-medium">{label}</span>
      {children}
      {error ? (
        <span className="text-destructive block text-[13px]">{error}</span>
      ) : null}
    </label>
  );
}
