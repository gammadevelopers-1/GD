import type { Metadata } from "next";

import { ConfidentialScreen } from "@/components/admin/company/confidential-screen";
import { PageSearch } from "@/components/admin/page-search";
import { requireRole } from "@/data/auth";
import { getConfidential } from "@/data/office";

export const metadata: Metadata = { title: "Confidential" };

export default async function ConfidentialPage() {
  await requireRole(["owner"]);
  const { folders, items } = await getConfidential();
  return (
    <div className="mx-auto max-w-6xl">
      <PageSearch label="Confidential" placeholder="Title or folder" />
      <ConfidentialScreen folders={folders} items={items} />
    </div>
  );
}
