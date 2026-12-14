import Link from "next/link";
import {
  ArrowRightLeft,
  CalendarDays,
  FileText,
  Flame,
  ListChecks,
  MessageSquare,
  NotebookPen,
  Reply,
  UserPen,
  UserPlus,
  UserRound,
} from "lucide-react";

import { ScrollArea } from "@/components/ui/scroll-area";
import { formatShortDay, formatTime } from "@/lib/booking/schedule";
import type { TimelineEvent } from "@/lib/sales/types";

const ICONS: Record<TimelineEvent["kind"], typeof FileText> = {
  added: UserPlus,
  note: NotebookPen,
  message_sent: MessageSquare,
  message_received: Reply,
  stage: ArrowRightLeft,
  temperature: Flame,
  context: UserPen,
  owner: UserRound,
  meeting: CalendarDays,
  step: ListChecks,
  file: FileText,
};

export function Timeline({
  events,
  timezone,
}: {
  events: TimelineEvent[];
  timezone: string;
}) {
  return (
    <ScrollArea className="pr-2.5" viewportClassName="max-h-128">
      <ol>
        {events.map((event, index) => {
          const Icon = ICONS[event.kind];
          return (
            <li key={event.id} className="relative flex gap-3 pb-4 last:pb-0">
              {index < events.length - 1 ? (
                <span
                  aria-hidden
                  className="absolute top-7 bottom-1 left-3 w-px bg-black/[0.08]"
                />
              ) : null}
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-black/[0.05]">
                <Icon className="size-3 text-black/55" />
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <p className="text-[13px] leading-5 text-black/80">
                  {event.meetingId ? (
                    <Link
                      href={`/sales/meetings/${event.meetingId}`}
                      className="underline-offset-4 hover:underline"
                    >
                      {event.title}
                    </Link>
                  ) : (
                    event.title
                  )}
                </p>
                {event.body ? (
                  <p className="mt-1 line-clamp-6 text-[12.5px] leading-[1.6] break-words whitespace-pre-wrap text-black/60">
                    {event.body}
                  </p>
                ) : null}
                <p className="mt-0.5 text-[11.5px] text-black/45 tabular-nums">
                  {event.actor && !event.title.includes(event.actor)
                    ? `${event.actor}, `
                    : ""}
                  {formatShortDay(event.createdAt, timezone)},{" "}
                  {formatTime(event.createdAt, timezone)}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </ScrollArea>
  );
}
