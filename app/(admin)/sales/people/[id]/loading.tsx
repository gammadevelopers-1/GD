import { PageBack } from "@/components/admin/page-back";
import { PersonSkeleton } from "@/components/admin/sales/skeletons";

export default function Loading() {
  return (
    <>
      <PageBack href="/sales/campaigns" label="Campaigns" />
      <PersonSkeleton />
    </>
  );
}
