"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Megaphone } from "lucide-react";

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
      className="text-gd-ink fixed inset-x-0 top-0 z-50 flex h-(--notice) items-center gap-3 bg-(--announcement) px-4"
    >
      <Megaphone className="size-4 shrink-0" />
      <Link
        href={`/announcements#${first.id}`}
        className={cn(
          "min-w-0 flex-1 truncate rounded text-sm font-semibold hover:underline",
          FOCUS_RING,
        )}
      >
        {first.body.replace(/\s+/g, " ")}
      </Link>
      <Button
        type="button"
        variant="ghost"
        className="text-gd-ink hover:bg-gd-ink/10 hover:text-gd-ink -mr-2 h-10 shrink-0 font-semibold md:h-8"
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
