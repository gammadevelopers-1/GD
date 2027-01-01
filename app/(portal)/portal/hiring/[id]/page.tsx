import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { CampaignScreen } from "@/components/admin/hiring/campaign-screen";
import { PortalTopBar } from "@/components/portal/portal-header";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getCampaign, getScheduling, publicOrigin } from "@/data/hiring";
import { requirePortalAccess } from "@/data/portal";
import { isUuid } from "@/lib/projects/validation";

export const metadata: Metadata = { title: "Applicants" };

// Someone outside the team, given this campaign. The row rules return it only
// to them; anyone else gets not found.
export default async function PortalHiringPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const viewer = await requirePortalAccess();
  const [found, origin, scheduling] = await Promise.all([
    getCampaign(id, { personId: viewer.id, manages: false }),
    publicOrigin(),
    getScheduling(id),
  ]);
  if (!found) notFound();

  return (
    <>
      <PortalTopBar viewer={viewer} />
      <div className="mx-auto max-w-[1480px] min-w-0 px-4 pt-2 pb-8 sm:px-6 sm:pb-10 lg:px-8 lg:pt-3 xl:px-10">
        <Link
          href="/portal"
          className="focus-visible:ring-brand/45 mb-4 inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-[13px] font-medium text-black/50 transition hover:text-black focus-visible:ring-2 focus-visible:outline-none"
        >
          <ArrowLeft className="size-4" />
          Back
        </Link>
        {/* The dashboard shell gives its pages this; the portal does not. */}
        <TooltipProvider>
          <CampaignScreen
            campaign={found.campaign}
            applications={found.applications}
            origin={origin}
            canEdit={false}
            backTo="/portal"
            scheduling={scheduling}
            here={`/portal/hiring/${id}`}
          />
        </TooltipProvider>
      </div>
    </>
  );
}
