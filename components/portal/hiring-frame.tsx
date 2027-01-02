import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { PortalTopBar } from "@/components/portal/portal-header";
import { TooltipProvider } from "@/components/ui/tooltip";

// What the dashboard shell gives the hiring pages, for the portal.
export function PortalHiringFrame({
  viewer,
  back,
  label,
  children,
}: {
  viewer: React.ComponentProps<typeof PortalTopBar>["viewer"];
  back: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <PortalTopBar viewer={viewer} />
      <div className="mx-auto max-w-[1480px] min-w-0 px-4 pt-2 pb-8 sm:px-6 sm:pb-10 lg:px-8 lg:pt-3 xl:px-10">
        <Link
          href={back}
          className="focus-visible:ring-brand/45 mb-3 inline-flex max-w-full items-center gap-1.5 rounded-lg px-1 py-1 text-[13px] font-medium text-black/50 transition hover:text-black focus-visible:ring-2 focus-visible:outline-none"
        >
          <ArrowLeft className="size-4 shrink-0" />
          <span className="truncate">{label}</span>
        </Link>
        <TooltipProvider>{children}</TooltipProvider>
      </div>
    </>
  );
}
