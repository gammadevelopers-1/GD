import { IdCard, Settings2 } from "lucide-react";
import { EmptyState } from "@/components/admin/empty-state";
import { EmployeeList } from "@/components/admin/employees/employee-list";
import { HoverLink } from "@/components/admin/link-wait";
import { PageHeading } from "@/components/admin/page-heading";
import { PageSearch } from "@/components/admin/page-search";
import { Button } from "@/components/ui/button";
import { requireTab } from "@/data/auth";
import { getInviteDrafts, getTeamDirectory } from "@/data/team";

export const metadata = { title: "Employees" };

export default async function EmployeesPage() {
  const viewer = await requireTab("employees");
  const people = await getTeamDirectory(viewer);

  return (
    <div className="mx-auto max-w-6xl">
      <PageSearch label="Employees" placeholder="Name or job title" />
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
      {people.length ? (
        <EmployeeList
          people={people}
          drafts={
            viewer.superAdmin ? await getInviteDrafts(viewer, people) : null
          }
          selfId={viewer.id}
        />
      ) : (
        <EmptyState
          icon={IdCard}
          title="Nobody here yet"
          description="People you add in Team show up here."
        />
      )}
    </div>
  );
}
