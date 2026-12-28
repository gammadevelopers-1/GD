import { notFound } from "next/navigation";
import { AttendanceButton } from "@/components/admin/attendance/attendance-dialog";
import { BackLink } from "@/components/admin/back-link";
import { EmployeeForm } from "@/components/admin/employees/employee-form";
import { EmployeeFiles, SalaryFiles } from "@/components/admin/employees/files";
import { MemberActions } from "@/components/admin/team/member-actions";
import { Face, StateBadge } from "@/components/admin/team/team-list";
import { getPeopleSettings } from "@/data/attendance";
import { requireTab } from "@/data/auth";
import { getEmployee, type EmployeeDetail } from "@/data/employees";
import { getInviteDrafts, type TeamMember } from "@/data/team";
import { ordinal, shiftMonth } from "@/lib/attendance/days";
import { formatDate } from "@/lib/projects/format";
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

function accountText({ invitedAt, activatedAt }: TeamMember) {
  const day = (at: string) => formatDate(at.slice(0, 10));
  if (activatedAt)
    return [
      invitedAt ? `Invited ${day(invitedAt)}` : null,
      `first signed in ${day(activatedAt)}`,
    ]
      .filter(Boolean)
      .join(", ")
      .replace(/^f/, "F");
  return invitedAt
    ? `Invited ${day(invitedAt)}, not signed in yet`
    : "Not invited yet";
}

export default async function EmployeePage({
  params,
}: {
  params: Promise<{ profileId: string }>;
}) {
  const { profileId } = await params;
  if (!isUuid(profileId)) notFound();
  const viewer = await requireTab("employees");
  const today = todayDay();
  const [employee, settings] = await Promise.all([
    getEmployee(profileId, viewer),
    getPeopleSettings(),
  ]);
  if (!employee) notFound();
  const drafts = viewer.superAdmin
    ? await getInviteDrafts(viewer, [employee])
    : null;

  return (
    <div className="mx-auto max-w-6xl">
      <BackLink href="/employees" className="mb-4">
        Employees
      </BackLink>

      <div className="mb-5 flex flex-wrap items-center gap-x-3.5 gap-y-3">
        <Face member={employee} className="size-12" />
        <div className="min-w-0 flex-1 basis-64">
          <div className="flex min-w-0 items-center gap-2.5">
            <h1 className="font-display truncate text-2xl leading-8 font-semibold tracking-[-0.035em]">
              {employee.fullName}
            </h1>
            <StateBadge state={employee.state} />
          </div>
          <p className="text-muted-foreground truncate text-[13px]">
            {[employee.jobTitle, ROLE_LABELS[employee.role], employee.email]
              .filter(Boolean)
              .join(", ")}
          </p>
          <p className="text-muted-foreground truncate text-[13px] tabular-nums">
            {accountText(employee)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {employee.keepsAttendance ? (
            <AttendanceButton
              person={{ id: employee.id, fullName: employee.fullName }}
              today={today}
            />
          ) : null}
          <MemberActions
            head
            member={employee}
            draft={drafts?.[employee.id] ?? null}
            isSelf={employee.id === viewer.id}
            page="/employees"
          />
        </div>
      </div>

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
        salary={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {settings.salaryDay ? (
              <span className="text-muted-foreground text-[13px]">
                Paid on the {ordinal(settings.salaryDay)}
              </span>
            ) : null}
            <SalaryFiles
              profileId={employee.id}
              files={employee.files}
              months={salaryMonths(employee, today)}
            />
          </div>
        }
        files={
          <EmployeeFiles
            key="files"
            profileId={employee.id}
            files={employee.files}
          />
        }
      />
    </div>
  );
}
