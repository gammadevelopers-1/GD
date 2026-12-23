import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AccountPanel } from "@/components/admin/team/account-panel";
import { DocumentsPanel } from "@/components/admin/team/documents-panel";
import { PersonEditor } from "@/components/admin/team/person-editor";
import { Face } from "@/components/admin/team/team-list";
import { PageHeading } from "@/components/admin/page-heading";
import { requireRole } from "@/data/auth";
import { getTeamPerson } from "@/data/team";
import { resolveLinkBase } from "@/lib/invites/base-url";
import { buildInviteEmail } from "@/lib/team/invite-email";
import { isUuid } from "@/lib/projects/validation";

export default async function TeamPersonPage({
  params,
}: {
  params: Promise<{ profileId: string }>;
}) {
  const { profileId } = await params;
  if (!isUuid(profileId)) notFound();

  const viewer = await requireRole(["owner"]);
  const person = await getTeamPerson(profileId, viewer);
  if (!person) notFound();

  const base = await resolveLinkBase();
  const draft = {
    profileId: person.id,
    fullName: person.fullName,
    email: person.email ?? "",
    ...buildInviteEmail({
      fullName: person.fullName,
      role: person.role,
      invitedBy: viewer.fullName,
      origin: base.ok ? base.origin : null,
    }),
  };

  return (
    <div className="mx-auto max-w-6xl">
      <Link
        href="/team"
        className="mb-4 inline-flex items-center gap-1.5 text-[12px] text-black/55 transition hover:text-black"
      >
        <ArrowLeft className="size-3.5" />
        Team
      </Link>

      <div className="flex items-start gap-3.5">
        <Face member={person} className="size-12" />
        <div className="pt-2">
          <PageHeading title={person.fullName} />
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <PersonEditor
          key={`${person.fullName} ${person.role} ${JSON.stringify(person.tabs)}`}
          person={person}
          isSelf={person.id === viewer.id}
        />

        <div className="space-y-5">
          <AccountPanel
            person={person}
            draft={draft}
            isSelf={person.id === viewer.id}
          />

          <DocumentsPanel profileId={person.id} documents={person.documents} />
        </div>
      </div>
    </div>
  );
}
