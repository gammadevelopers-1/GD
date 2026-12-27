import type { Metadata } from "next";

import { MeetingsScreen } from "@/components/admin/sales/meetings-screen";
import { getMeetings, getSalesOptions, requireSales } from "@/data/sales";
import { PAGE_SIZE, readPage } from "@/lib/sales/filters";
import {
  readMeetingFilters,
  readMeetingTab,
} from "@/lib/sales/meeting-filters";

export const metadata: Metadata = { title: "Meetings" };

export default async function MeetingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ access }, query] = await Promise.all([
    requireSales("use", "sales_meetings"),
    searchParams,
  ]);
  const tab = readMeetingTab(query);
  const page = readPage(query);
  const read = readMeetingFilters(query);
  const filters = access.owner ? read : { ...read, owner: null };
  const [list, options] = await Promise.all([
    getMeetings(tab, filters, (page - 1) * PAGE_SIZE),
    getSalesOptions(),
  ]);

  return (
    <MeetingsScreen
      list={list}
      tab={tab}
      page={page}
      filters={filters}
      options={options}
      everyone={access.owner}
      now={new Date().getTime()}
    />
  );
}
