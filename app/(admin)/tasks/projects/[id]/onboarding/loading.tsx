import { PageBack } from "@/components/admin/page-back";
import { ContractSkeleton } from "@/components/portal/work/skeletons";

export default function Loading() {
  return (
    <>
      <PageBack href="/tasks/projects" label="Projects" />
      <ContractSkeleton />
    </>
  );
}
