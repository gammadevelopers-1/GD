import { PortfolioScreen } from "@/components/admin/company/portfolio-screen";
import { PageSearch } from "@/components/admin/page-search";
import { requireTab } from "@/data/auth";
import { getPortfolio } from "@/data/company";

export const metadata = { title: "Portfolio" };

export default async function PortfolioPage() {
  await requireTab("portfolio");
  return (
    <div className="mx-auto max-w-6xl">
      <PageSearch label="Portfolio" placeholder="Name or notes" />
      <PortfolioScreen items={await getPortfolio()} />
    </div>
  );
}
