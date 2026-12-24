import { DocumentsScreen } from "@/components/admin/company/documents-screen";
import { PageSearch } from "@/components/admin/page-search";
import { requireTab } from "@/data/auth";
import { getCompanyDocuments, getCompanyTags } from "@/data/company";

export const metadata = { title: "Documents" };

export default async function DocumentsPage() {
  await requireTab("documents");
  const [documents, tags] = await Promise.all([
    getCompanyDocuments(),
    getCompanyTags(),
  ]);
  return (
    <div className="mx-auto max-w-6xl">
      <PageSearch label="Documents" placeholder="Title, file name or tag" />
      <DocumentsScreen documents={documents} tags={tags} />
    </div>
  );
}
