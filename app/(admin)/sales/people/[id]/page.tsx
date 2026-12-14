import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PersonScreen } from "@/components/admin/sales/person-screen";
import { getPerson, getSalesOptions, requireSales } from "@/data/sales";
import { isUuid } from "@/lib/projects/validation";

export const metadata: Metadata = { title: "Prospect" };

export default async function PersonPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ viewer, access }, { id }] = await Promise.all([
    requireSales(),
    params,
  ]);
  if (!isUuid(id)) notFound();
  const [page, options] = await Promise.all([getPerson(id), getSalesOptions()]);
  if (!page) notFound();

  return (
    <PersonScreen
      page={page}
      options={options}
      viewerId={viewer.id}
      now={new Date().getTime()}
      canRemove={access.setup}
    />
  );
}
