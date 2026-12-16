import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CallScreen } from "@/components/admin/sales/call-screen";
import { getCall, getSalesOptions, requireSales } from "@/data/sales";
import { isUuid } from "@/lib/projects/validation";

export const metadata: Metadata = { title: "Meeting" };

export default async function CallPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ viewer }, { id }] = await Promise.all([requireSales(), params]);
  if (!isUuid(id)) notFound();
  const [page, options] = await Promise.all([getCall(id), getSalesOptions()]);
  if (!page) notFound();

  return (
    <CallScreen
      page={page}
      options={options}
      viewerId={viewer.id}
      now={new Date().getTime()}
    />
  );
}
