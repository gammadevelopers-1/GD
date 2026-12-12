"use client";

import { useRouter } from "next/navigation";

import { MeetingRows } from "@/components/super-admin/meetings-board";
import type { Meeting } from "@/lib/booking/types";

export function UpcomingList({
  meetings,
  timezone,
  now,
}: {
  meetings: Meeting[];
  timezone: string;
  now: number;
}) {
  const router = useRouter();
  return (
    <MeetingRows
      meetings={meetings}
      timezone={timezone}
      now={now}
      onOpen={(id) => router.push(`/super-admin/meetings?open=${id}`)}
    />
  );
}
