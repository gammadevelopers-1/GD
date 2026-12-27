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
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [{ access }, page, options] = await Promise.all([
    requireSales(),
    getPerson(id),
    getSalesOptions(),
  ]);
  if (!page) notFound();

  return (
    <PersonScreen
      key={page.person.id}
      page={page}
      options={options}
      now={new Date().getTime()}
      canRemove={access.setup}
      everyone={access.owner}
    />
  );
}
