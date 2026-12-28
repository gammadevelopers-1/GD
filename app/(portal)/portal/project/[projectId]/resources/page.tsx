import type { Metadata } from "next";

import { PageAlerts } from "@/components/admin/page-alerts";
import { ClientResources } from "@/components/portal/work/client-resources";
import { getClientFiles } from "@/data/client-files";
import { openClientProject } from "@/data/client-portal";
import { clientPage } from "@/lib/clients/pages";

export const metadata: Metadata = { title: "Resources" };

type Props = { params: Promise<{ projectId: string }> };

export default async function ClientResourcesPage({ params }: Props) {
  const { projectId } = await params;
  const { viewer } = await openClientProject(projectId);
  return (
    <div className="mx-auto max-w-6xl">
      <PageAlerts path={clientPage(projectId, "/resources")} />
      <ClientResources
        projectId={projectId}
        files={await getClientFiles(projectId)}
        me={viewer.id}
      />
    </div>
  );
}
