import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PersonMonthView } from "@/components/admin/attendance/person-month";
import { EmployeeFiles } from "@/components/admin/employees/files";
import { EmployeeForm } from "@/components/admin/employees/employee-form";
import { HoverLink } from "@/components/admin/link-wait";
import { Face } from "@/components/admin/team/team-list";
import { Button } from "@/components/ui/button";
import { getPeopleSettings, getPersonMonth } from "@/data/attendance";
import { requireRole } from "@/data/auth";
import { getEmployee, type EmployeeDetail } from "@/data/employees";
import { ordinal, readMonth, shiftMonth } from "@/lib/attendance/days";
import { isUuid } from "@/lib/projects/validation";
import { ROLE_LABELS } from "@/lib/team/records";
import { todayDay } from "@/lib/work/tasks";

export const metadata = { title: "Employee" };

// The last 12 months since they joined, and any older month that has a file.
function salaryMonths({ record, files }: EmployeeDetail, today: string) {
  const now = today.slice(0, 7);
  const joined = record.startDate?.slice(0, 7) ?? "";
  const recent = Array.from({ length: 12 }, (_, index) =>
    shiftMonth(now, -index),
  ).filter((month) => month >= joined);
  const saved = files.flatMap((file) => file.month ?? []);
  return [...new Set([...recent, ...saved])].sort().reverse();
}

export default async function EmployeePage({
  params,
  searchParams,
}: {
  params: Promise<{ profileId: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const { profileId } = await params;
  if (!isUuid(profileId)) notFound();
  const viewer = await requireRole(["owner"]);
  const today = todayDay();
  const month = readMonth((await searchParams).month, today);
  const [employee, settings, attendance] = await Promise.all([
    getEmployee(profileId, viewer),
    getPeopleSettings(),
    getPersonMonth(profileId, month),
  ]);
  if (!employee) notFound();

  return (
    <div className="mx-auto max-w-6xl">
      <HoverLink
        href="/employees"
        mark={false}
        className="text-muted-foreground hover:text-foreground mb-4 inline-flex items-center gap-1.5 text-[13px]"
      >
        <ArrowLeft className="size-3.5" />
        Employees
      </HoverLink>

      <div className="mb-6 flex flex-wrap items-center gap-x-3.5 gap-y-3">
        <Face member={employee} className="size-12" />
        <div className="min-w-0 flex-1">
          <h1 className="font-display truncate text-2xl leading-8 font-semibold tracking-[-0.035em]">
            {employee.fullName}
          </h1>
          <p className="text-muted-foreground truncate text-[13px]">
            {[ROLE_LABELS[employee.role], employee.email]
              .filter(Boolean)
              .join(", ")}
          </p>
        </div>
        <Button asChild variant="outline" className="h-10 md:h-8">
          <HoverLink href={`/team/${employee.id}`} mark={false}>
            Account and access
          </HoverLink>
        </Button>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <EmployeeForm
          key={JSON.stringify([
            employee.record,
            employee.keepsAttendance,
            employee.workDays,
            settings.workDays,
          ])}
          employee={employee}
          usualLeaves={settings.leavesPerYear}
          teamDays={settings.workDays}
        />
        <EmployeeFiles
          profileId={employee.id}
          files={employee.files}
          months={salaryMonths(employee, today)}
          salaryDate={settings.salaryDay ? ordinal(settings.salaryDay) : null}
        />
      </div>

      {attendance ? (
        <section className="mt-8">
          <h2 className="mb-3 text-base font-semibold">Attendance</h2>
          <PersonMonthView
            path={`/employees/${employee.id}`}
            month={month}
            today={today}
            record={attendance}
          />
        </section>
      ) : null}
    </div>
  );
}
