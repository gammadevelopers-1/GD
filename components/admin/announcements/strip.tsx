"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";

import { readAnnouncement } from "@/app/(admin)/announcements/actions";
import { Button } from "@/components/ui/button";
import { FOCUS_RING } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";

export function AnnouncementStrip({
  waiting,
}: {
  waiting: { id: string; body: string }[];
}) {
  const router = useRouter();
  const [closed, setClosed] = useState<string[]>([]);
  const [first] = waiting.filter((item) => !closed.includes(item.id));
  if (!first) return null;

  const close = async () => {
    setClosed([...closed, first.id]);
    await readAnnouncement(first.id).catch(() => null);
    router.refresh();
  };

  return (
    <aside
      data-announcement
      aria-label="Announcement"
      className="bg-gd-green/14 border-gd-green/25 sticky top-14 z-20 flex h-11 items-center gap-3 border-y px-4 backdrop-blur-xl sm:px-6 lg:px-8 xl:px-10"
    >
      <BellRing className="text-gd-green-ink size-4 shrink-0" />
      <Link
        href={`/announcements#${first.id}`}
        className={cn(
          "min-w-0 flex-1 truncate rounded text-sm font-medium hover:underline",
          FOCUS_RING,
        )}
      >
        {first.body.replace(/\s+/g, " ")}
      </Link>
      <Button
        type="button"
        variant="ghost"
        className="text-gd-green-ink -mr-2 h-10 shrink-0 md:h-8"
        onClick={() => void close()}
      >
        Got it
      </Button>
    </aside>
  );
}

// Opening the page counts as reading.
export function ReadAll() {
  const router = useRouter();
  useEffect(() => {
    readAnnouncement()
      .then(() => router.refresh())
      .catch(() => null);
  }, [router]);
  return null;
}
