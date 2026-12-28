import { notFound } from "next/navigation";

import { BackLink } from "@/components/admin/back-link";
import { PortfolioItemScreen } from "@/components/admin/company/portfolio-item";
import { requireTab } from "@/data/auth";
import { getPortfolio, getPortfolioFiles } from "@/data/company";
import { isUuid } from "@/lib/projects/validation";

export const metadata = { title: "Portfolio" };

export default async function PortfolioItemPage({
  params,
}: {
  params: Promise<{ itemId: string }>;
}) {
  const { itemId } = await params;
  const viewer = await requireTab("portfolio");
  if (!isUuid(itemId)) notFound();
  const [[item], files] = await Promise.all([
    getPortfolio(itemId),
    getPortfolioFiles(itemId),
  ]);
  if (!item) notFound();

  return (
    <div className="mx-auto max-w-6xl">
      <BackLink href="/portfolio" className="mb-4">
        Portfolio
      </BackLink>
      <PortfolioItemScreen item={{ ...item, files }} me={viewer.id} />
    </div>
  );
}
