import { Megaphone } from "lucide-react";

import { getAnnouncementsToday } from "@/data/office";
import { cn } from "@/lib/utils";

// Stays on the dashboard until the last day, also after it is read.
export async function AnnouncementsToday({
  className,
}: {
  className?: string;
}) {
  const news = await getAnnouncementsToday();
  if (!news.length) return null;
  return (
    <section
      aria-label="Announcements"
      className={cn(
        "border-brand/40 bg-brand/12 divide-y divide-black/[0.06] rounded-2xl border px-4",
        className,
      )}
    >
      {news.map((item) => (
        <p
          key={item.id}
          className="flex items-start gap-3 py-3 text-sm leading-6 font-medium"
        >
          <Megaphone className="text-gd-green-ink mt-1 size-4 shrink-0" />
          <span className="min-w-0 [overflow-wrap:anywhere] whitespace-pre-line">
            {item.body}
          </span>
        </p>
      ))}
    </section>
  );
}
