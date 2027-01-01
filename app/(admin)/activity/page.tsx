import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ActivityScreen } from "@/components/admin/activity/activity-screen";
import { requireViewer } from "@/data/auth";
import { AREAS, canReadActivity, getActivity } from "@/data/activity";
import { isUuid } from "@/lib/projects/validation";

export const metadata: Metadata = { title: "Activity log" };
export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<{
    person?: string;
    area?: string;
    q?: string;
    before?: string;
  }>;
};

// Everything that happened in the dashboard, in plain words. Only the log
// readers (Ghulam) get this page; everyone else gets "not found".
export default async function ActivityPage({ searchParams }: Props) {
  await requireViewer();
  if (!(await canReadActivity())) notFound();
  const params = await searchParams;
  const filters = {
    person: params.person && isUuid(params.person) ? params.person : null,
    area: AREAS.includes(params.area as (typeof AREAS)[number])
      ? (params.area as string)
      : null,
    search: params.q?.trim().slice(0, 100) || null,
    before: Number(params.before) > 0 ? Number(params.before) : null,
  };
  const found = await getActivity(filters);
  return <ActivityScreen {...found} filters={filters} areas={[...AREAS]} />;
}
