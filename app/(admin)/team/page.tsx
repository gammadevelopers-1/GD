import { Suspense } from "react";
import { UsersRound } from "lucide-react";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeading } from "@/components/admin/page-heading";
import { PageSearch } from "@/components/admin/page-search";
import { AddMember } from "@/components/admin/team/add-member";
import { TeamList } from "@/components/admin/team/team-list";
import { CardGridSkeleton } from "@/components/admin/skeletons";
import { PeopleAccounts } from "@/components/admin/work/people-accounts";
import { requireRole, type Viewer } from "@/data/auth";
import { getTeamDirectory } from "@/data/team";
import { getAccounts, getWorkPeople } from "@/data/work";
import { resolveLinkBase } from "@/lib/invites/base-url";
import { buildInviteEmail } from "@/lib/team/invite-email";

export const metadata = { title: "Team" };

export default async function TeamPage() {
  const viewer = await requireRole(["owner"]);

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
  const base = await resolveLinkBase();
  const drafts = Object.fromEntries(
    members.map(({ id, fullName, email, role }) => [
      id,
      {
        profileId: id,
        fullName,
        email: email ?? "",
        ...buildInviteEmail({
          fullName,
          role,
          invitedBy: viewer.fullName,
          origin: base.ok ? base.origin : null,
        }),
      },
    ]),
  );
  const list = { drafts, selfId: viewer.id };
  const active = members.filter((member) => member.state !== "archived");
  const archived = members.filter((member) => member.state === "archived");

  return (
    <>
      {active.length ? (
        <TeamList members={active} {...list} />
      ) : (
        <EmptyState
          icon={UsersRound}
          title="Nobody here yet"
          description="Add the first person and send them an invitation to set a password."
        />
      )}

      {archived.length ? (
        <section className="mt-8">
          <h2 className="text-base font-semibold">Deactivated</h2>
          <div className="mt-3">
            <TeamList members={archived} {...list} />
          </div>
        </section>
      ) : null}
    </>
  );
}
