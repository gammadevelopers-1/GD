import { notFound } from "next/navigation";
import { PageHeading } from "@/components/admin/page-heading";
import { ProfileEditor } from "@/components/admin/profile/profile-editor";
import { requireViewer } from "@/data/auth";
import { getMyProfile } from "@/data/profile";

export const metadata = { title: "Profile" };

export default async function ProfilePage() {
  const profile = await getMyProfile(await requireViewer());
  if (!profile) notFound();

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeading title="Profile" />
      <ProfileEditor
        key={`${profile.firstName} ${profile.lastName}`}
        profile={profile}
      />
    </div>
  );
}
