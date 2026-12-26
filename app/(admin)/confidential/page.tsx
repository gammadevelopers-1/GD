import type { Metadata } from "next";

import { ConfidentialScreen } from "@/components/admin/company/confidential-screen";
import { requireRole } from "@/data/auth";
import { getConfidential } from "@/data/office";

export const metadata: Metadata = { title: "Confidential" };

export default async function ConfidentialPage() {
  await requireRole(["owner"]);
  const { items, tags } = await getConfidential();
  return (
    <div className="mx-auto max-w-6xl">
      <ConfidentialScreen items={items} tags={tags} />
    </div>
  );
}
