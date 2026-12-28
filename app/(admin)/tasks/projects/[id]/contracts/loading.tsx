import { PageBack } from "@/components/admin/page-back";
import { RowsSkeleton } from "@/components/portal/work/skeletons";

export default function Loading() {
  return (
    <>
      <PageBack href="/tasks/projects" label="Projects" />
      <RowsSkeleton heading="Contracts" />
    </>
  );
}
