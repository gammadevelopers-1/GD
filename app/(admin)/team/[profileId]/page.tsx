import { notFound } from "next/navigation";
import { BackLink } from "@/components/admin/back-link";
import { AccountPanel } from "@/components/admin/team/account-panel";
import { PersonEditor } from "@/components/admin/team/person-editor";
import { Face } from "@/components/admin/team/team-list";
import { PageHeading } from "@/components/admin/page-heading";
import { requireAccounts } from "@/data/auth";
import { getInviteDrafts, getTeamPerson } from "@/data/team";
import { isUuid } from "@/lib/projects/validation";

export default async function TeamPersonPage({
  params,
}: {
  params: Promise<{ profileId: string }>;
}) {
  const { profileId } = await params;
  if (!isUuid(profileId)) notFound();

  const viewer = await requireAccounts();
  const person = await getTeamPerson(profileId, viewer);
  if (!person) notFound();

  const drafts = await getInviteDrafts(viewer, [person]);

  return (
    <div className="mx-auto max-w-6xl">
      <BackLink href="/team" className="mb-4">
        Team
      </BackLink>

      <div className="flex items-start gap-3.5">
        <Face member={person} className="size-12" />
        <div className="pt-2">
          <PageHeading title={person.fullName} />
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <PersonEditor
          key={JSON.stringify([
            person.fullName,
            person.role,
            person.jobTitle,
            person.tabs,
          ])}
          person={person}
          isSelf={person.id === viewer.id}
        />

        <div className="space-y-5">
          <AccountPanel
            person={person}
            draft={drafts[person.id]}
            isSelf={person.id === viewer.id}
          />
        </div>
      </div>
    </div>
  );
}
