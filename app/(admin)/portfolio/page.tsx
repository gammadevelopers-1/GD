import { redirect } from "next/navigation";

import { PortfolioScreen } from "@/components/admin/company/portfolio-screen";
import { PageSearch } from "@/components/admin/page-search";
import { requireTab } from "@/data/auth";
import { getPortfolio } from "@/data/company";
import { isUuid } from "@/lib/projects/validation";

export const metadata = { title: "Portfolio" };

export default async function PortfolioPage({
  searchParams,
}: {
  searchParams: Promise<{ open?: string }>;
}) {
  await requireTab("portfolio");
  // Old links opened a project this way.
  const { open } = await searchParams;
  if (open && isUuid(open)) redirect(`/portfolio/${open}`);

  return (
    <div className="mx-auto max-w-6xl">
      <PageSearch label="Portfolio" placeholder="Name, link or notes" />
      <PortfolioScreen items={await getPortfolio()} />
    </div>
  );
}
