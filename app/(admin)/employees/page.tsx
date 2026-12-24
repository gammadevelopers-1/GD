import { IdCard, Settings2 } from "lucide-react";
import { EmptyState } from "@/components/admin/empty-state";
import { EmployeeList } from "@/components/admin/employees/employee-list";
import { HoverLink } from "@/components/admin/link-wait";
import { PageHeading } from "@/components/admin/page-heading";
import { PageSearch } from "@/components/admin/page-search";
import { Button } from "@/components/ui/button";
import { getTotals } from "@/data/attendance";
import { requireRole } from "@/data/auth";
import { getEmployees } from "@/data/employees";
import { todayDay } from "@/lib/work/tasks";

export const metadata = { title: "Employees" };

export default async function EmployeesPage() {
  const viewer = await requireRole(["owner"]);
  const year = todayDay().slice(0, 4);
  const [employees, totals] = await Promise.all([
    getEmployees(viewer),
    getTotals(`${year}-01-01`, `${year}-12-31`),
  ]);
  const rows = employees.map((person) => ({
    ...person,
    year: totals.get(person.id) ?? null,
  }));
  const active = rows.filter((person) => person.isActive);
  const gone = rows.filter((person) => !person.isActive);

  return (
    <div className="mx-auto max-w-6xl">
      <PageSearch label="Employees" placeholder="Name, job or phone" />
      <PageHeading
        title="Employees"
        action={
          <Button asChild variant="outline" className="h-10 md:h-8">
            <HoverLink href="/settings?tab=employees" mark={false}>
              <Settings2 />
              Leaves and salary date
            </HoverLink>
          </Button>
        }
      />
      {active.length ? (
        <EmployeeList employees={active} />
      ) : (
        <EmptyState
          icon={IdCard}
          title="Nobody here yet"
          description="People you add in Team show up here."
        />
      )}
      {gone.length ? (
        <section className="mt-8">
          <h2 className="mb-3 text-base font-semibold">Deactivated</h2>
          <EmployeeList employees={gone} />
        </section>
      ) : null}
    </div>
  );
}
