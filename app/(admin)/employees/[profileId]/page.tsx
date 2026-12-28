import { notFound } from "next/navigation";
import { BackLink } from "@/components/admin/back-link";
import { PersonMonthView } from "@/components/admin/attendance/person-month";
import { EmployeeFiles } from "@/components/admin/employees/files";
import { EmployeeForm } from "@/components/admin/employees/employee-form";
import {
  PersonTabs,
  type PersonTab,
} from "@/components/admin/employees/person-tabs";
import { AccountPanel } from "@/components/admin/team/account-panel";
import { PersonEditor } from "@/components/admin/team/person-editor";
import { Face, StateBadge } from "@/components/admin/team/team-list";
import { getPeopleSettings, getPersonMonth } from "@/data/attendance";
import { requireTab } from "@/data/auth";
import { getEmployee, type EmployeeDetail } from "@/data/employees";
import { getInviteDrafts, getTeamPerson } from "@/data/team";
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
  searchParams: Promise<{ month?: string; tab?: string }>;
}) {
  const { profileId } = await params;
  if (!isUuid(profileId)) notFound();
  const viewer = await requireTab("employees");
  const query = await searchParams;
  const today = todayDay();
  const month = readMonth(query.month, today);
  const [employee, settings, attendance, account] = await Promise.all([
    getEmployee(profileId, viewer),
    getPeopleSettings(),
    getPersonMonth(profileId, month),
    viewer.superAdmin ? getTeamPerson(profileId, viewer) : null,
  ]);
  if (!employee) notFound();
  const path = `/employees/${employee.id}`;

  const tabs: PersonTab[] = [
    {
      key: "details",
      label: "Details",
      content: (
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
      ),
    },
  ];
  if (attendance)
    tabs.push({
      key: "attendance",
      label: "Attendance",
      content: (
        <PersonMonthView
          path={path}
          month={month}
          today={today}
          record={attendance}
        />
      ),
    });
  if (account) {
    const drafts = await getInviteDrafts(viewer, [account]);
    const isSelf = account.id === viewer.id;
    tabs.push({
      key: "access",
      label: "Role and access",
      content: (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <PersonEditor
            key={JSON.stringify([
              account.fullName,
              account.role,
              account.jobTitle,
              account.tabs,
            ])}
            person={account}
            isSelf={isSelf}
          />
          <AccountPanel
            person={account}
            draft={drafts[account.id]}
            isSelf={isSelf}
            back="/employees"
          />
        </div>
      ),
    });
  }
  const asked = query.tab ?? (query.month ? "attendance" : "details");

  return (
    <div className="mx-auto max-w-6xl">
      <BackLink href="/employees" className="mb-4">
        Employees
      </BackLink>

      <div className="mb-5 flex flex-wrap items-center gap-x-3.5 gap-y-3">
        <Face member={employee} className="size-12" />
        <div className="min-w-0 flex-1">
          <h1 className="font-display truncate text-2xl leading-8 font-semibold tracking-[-0.035em]">
            {employee.fullName}
          </h1>
          <p className="text-muted-foreground truncate text-[13px]">
            {[employee.jobTitle, ROLE_LABELS[employee.role], employee.email]
              .filter(Boolean)
              .join(", ")}
          </p>
        </div>
        <StateBadge state={employee.state} />
      </div>

      <PersonTabs
        path={path}
        tab={tabs.some(({ key }) => key === asked) ? asked : "details"}
        tabs={tabs}
      />
    </div>
  );
}
