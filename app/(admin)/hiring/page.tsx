import type { Metadata } from "next";

import { HiringScreen } from "@/components/admin/hiring/hiring-screen";
import { requireTab } from "@/data/auth";
import { getCampaigns, getMailbox, publicOrigin } from "@/data/hiring";
import { canChange } from "@/lib/team/tabs";

export const metadata: Metadata = { title: "Hiring" };

// Opens for the Hiring tab, and for anyone given single campaigns, who then
// sees only those.
export default async function HiringPage() {
  const viewer = await requireTab("hiring");
  const manages = canChange(viewer, "hiring");
  const [campaigns, origin, mailbox] = await Promise.all([
    getCampaigns({ personId: viewer.id, manages }),
    publicOrigin(),
    manages ? getMailbox() : null,
  ]);
  return (
    <HiringScreen
      campaigns={campaigns}
      origin={origin}
      canEdit={manages}
      mailbox={mailbox}
    />
  );
}
