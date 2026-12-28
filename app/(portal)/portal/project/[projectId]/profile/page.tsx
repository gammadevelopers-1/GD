import type { Metadata } from "next";

import { PageHeading } from "@/components/admin/page-heading";
import { ClientProfile } from "@/components/portal/work/client-profile";
import { openClientProject } from "@/data/client-portal";

export const metadata: Metadata = { title: "Profile" };

type Props = { params: Promise<{ projectId: string }> };

export default async function ClientProfilePage({ params }: Props) {
  const { viewer } = await openClientProject((await params).projectId);
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeading title="Profile" />
      <ClientProfile key={viewer.fullName} viewer={viewer} />
    </div>
  );
}
