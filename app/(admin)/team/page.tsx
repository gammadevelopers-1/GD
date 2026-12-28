import { Suspense } from "react";
import { UsersRound } from "lucide-react";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeading } from "@/components/admin/page-heading";
import { PageSearch } from "@/components/admin/page-search";
import { AddMember } from "@/components/admin/team/add-member";
import { TeamList } from "@/components/admin/team/team-list";
import { CardGridSkeleton } from "@/components/admin/skeletons";
import { PeopleAccounts } from "@/components/admin/work/people-accounts";
import { requireAccounts, type Viewer } from "@/data/auth";
import { getInviteDrafts, getTeamDirectory } from "@/data/team";
import { getAccounts, getWorkPeople } from "@/data/work";

export const metadata = { title: "Team" };

export default async function TeamPage() {
  const viewer = await requireAccounts();

  return (
    <div className="mx-auto max-w-6xl">
      <PageSearch label="Team" placeholder="Name or email" />
      <PageHeading
        title="Team"
        action={
          <div className="flex gap-2 max-sm:[&>[data-variant=admin-cta]]:flex-1">
            <Suspense fallback={null}>
              <TaskNames />
            </Suspense>
            <AddMember />
          </div>
        }
      />

      <Suspense fallback={<CardGridSkeleton count={6} height="h-40" />}>
        <TeamDirectory viewer={viewer} />
      </Suspense>
    </div>
  );
}

// Which account each name on the tasks belongs to.
async function TaskNames() {
  const [people, accounts] = await Promise.all([
    getWorkPeople(),
    getAccounts(),
  ]);
  return <PeopleAccounts people={people} accounts={accounts} />;
}

async function TeamDirectory({ viewer }: { viewer: Viewer }) {
  const members = await getTeamDirectory(viewer);
  return members.length ? (
    <TeamList
      members={members}
      drafts={await getInviteDrafts(viewer, members)}
      selfId={viewer.id}
    />
  ) : (
    <EmptyState
      icon={UsersRound}
      title="Nobody here yet"
      description="Add the first person and send them an invitation to set a password."
    />
  );
}
