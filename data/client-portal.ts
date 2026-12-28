import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { getContracts } from "@/data/contracts";
import { requirePortalAccess } from "@/data/portal";
import { getClientWork } from "@/data/project-clients";
import { TEAM_ZONE } from "@/lib/clients/meeting";
import { isUuid } from "@/lib/projects/validation";

// The signed in client and the project of this page. Someone else's project sends them to their own.
export const openClientProject = cache(async (projectId: string) => {
  const viewer = await requirePortalAccess();
  const work = isUuid(projectId) ? await getClientWork(projectId) : null;
  if (!work || work.project?.id !== projectId) redirect("/portal");
  return {
    viewer,
    work,
    project: work.project,
    zone: work.timezone ?? TEAM_ZONE,
  };
});

export const getClientContracts = cache(getContracts);
