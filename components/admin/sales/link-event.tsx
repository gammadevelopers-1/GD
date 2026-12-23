"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Link2, Search } from "lucide-react";
import { toast } from "sonner";

import {
  calendarEvents,
  linkEvent,
  unlinkEvent,
} from "@/app/(admin)/sales/actions";
import { ConfirmDialog, FormDialog } from "@/components/admin/sales/controls";
import { Nothing, Problem } from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { formatRange, formatShortDay } from "@/lib/booking/schedule";
import type { Call, LinkOption } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

export function sayLinked(meetingId: string) {
  toast.success("Meeting linked", {
    action: {
      label: "Undo",
      onClick: () =>
        void unlinkEvent(meetingId).then(
          (result) =>
            result.ok ? toast.success("Unlinked") : toast.error(result.message),
          () => toast.error("The server did not answer. Try again."),
        ),
    },
  });
}

export function LinkEventDialog({
  open,
  onClose,
  personId,
  timezone,
  now,
}: {
  open: boolean;
  onClose: () => void;
  personId: string;
  timezone: string;
  now: number;
}) {
  return (
    <FormDialog open={open} onClose={onClose} title="Link a calendar booking">
      <EventList
        personId={personId}
        timezone={timezone}
        now={now}
        onLinked={(id) => {
          onClose();
          sayLinked(id);
        }}
      />
    </FormDialog>
  );
}

function EventList({
  personId,
  timezone,
  now,
  onLinked,
}: {
  personId: string;
  timezone: string;
  now: number;
  onLinked: (meetingId: string) => void;
}) {
  const [loaded, setLoaded] = useState<{
    events: LinkOption[];
    problem: string | null;
  } | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const { pending, problem, save } = useSave();

  useEffect(() => {
    let current = true;
    calendarEvents(personId).then(
      (result) =>
        current &&
        setLoaded(
          result.ok
            ? { events: result.data, problem: null }
            : { events: [], problem: result.message },
        ),
      () =>
        current &&
        setLoaded({
          events: [],
          problem: "The server did not answer. Try again.",
        }),
    );
    return () => {
      current = false;
    };
  }, [personId]);

  if (!loaded)
    return (
      <div aria-busy="true" aria-label="Reading Google Calendar">
        <Skeleton className="h-9 w-full rounded-lg md:h-8" />
        <div className="mt-3 space-y-2">
          {[0, 1, 2, 3].map((row) => (
            <Skeleton key={row} className="h-14 w-full rounded-lg" />
          ))}
        </div>
      </div>
    );
  if (loaded.problem) return <Problem>{loaded.problem}</Problem>;
  if (!loaded.events.length)
    return <Nothing>No events in Google Calendar to link.</Nothing>;

  const text = query.trim().toLowerCase();
  const shown = loaded.events.filter(
    (event) =>
      !text ||
      event.title.toLowerCase().includes(text) ||
      event.guests.some((guest) => guest.includes(text)),
  );
  const ended = (event: LinkOption) => new Date(event.endsAt).getTime() <= now;
  const coming = shown.filter((event) => !ended(event));
  const earlier = shown.filter(ended).reverse();
  const groups = [
    {
      title: "Looks like them",
      events: [...coming, ...earlier].filter((event) => event.match),
    },
    { title: "Coming up", events: coming.filter((event) => !event.match) },
    { title: "Earlier", events: earlier.filter((event) => !event.match) },
  ].filter((group) => group.events.length);

  const link = (event: LinkOption) => {
    setPicked(event.id);
    save(() => linkEvent(personId, event.id), {
      done: (data) => onLinked(data.id),
    });
  };

  return (
    <div className="min-w-0">
      <div className="relative">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          type="search"
          aria-label="Search events"
          placeholder="Search by title or email"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="h-9 pl-9 md:h-8"
        />
      </div>
      {problem ? <Problem className="mt-3">{problem.message}</Problem> : null}
      <div className="-mx-2 mt-3 max-h-[min(26rem,calc(100dvh-14rem))] [scrollbar-width:none] overflow-y-auto px-2 [&::-webkit-scrollbar]:hidden">
        {groups.length ? (
          groups.map((group) => (
            <section key={group.title} className="mb-3 last:mb-0">
              <h3 className="text-muted-foreground mb-1 px-2 text-xs font-medium">
                {group.title}
              </h3>
              <ul className="space-y-0.5">
                {group.events.map((event) => (
                  <li key={event.id}>
                    <Button
                      type="button"
                      variant="ghost"
                      size="none"
                      disabled={pending}
                      onClick={() => link(event)}
                      className="group/event h-auto w-full justify-between gap-3 rounded-lg px-2 py-2 text-left whitespace-normal disabled:opacity-100"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {event.title}
                        </span>
                        <span className="text-muted-foreground block truncate text-[13px] font-normal tabular-nums">
                          {formatShortDay(event.startsAt, timezone)},{" "}
                          {formatRange(event, timezone)}
                          {event.guests.length
                            ? `, ${event.guests[0]}${event.guests.length > 1 ? ` +${event.guests.length - 1}` : ""}`
                            : ""}
                        </span>
                      </span>
                      {pending && picked === event.id ? (
                        <Spinner />
                      ) : (
                        <span
                          className={cn(
                            "text-muted-foreground flex items-center gap-1 text-[13px] opacity-0 transition-opacity duration-150 group-hover/event:opacity-100 group-focus-visible/event:opacity-100",
                            "[@media(hover:none)]:opacity-100",
                          )}
                        >
                          <Link2 className="size-3.5" />
                          Link
                        </span>
                      )}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        ) : (
          <Nothing>No events match.</Nothing>
        )}
      </div>
    </div>
  );
}

export function UnlinkButton({ call }: { call: Call }) {
  const [asking, setAsking] = useState(false);
  const { pending, problem, save } = useSave();
  const router = useRouter();
  return (
    <>
      <Button
        type="button"
        variant="link"
        size="none"
        className="text-muted-foreground hover:text-foreground h-auto p-0 text-[13px] font-normal"
        onClick={() => setAsking(true)}
      >
        Unlink
      </Button>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        question={`Unlink this event from ${call.name || "this lead"}?`}
        confirm="Unlink"
        pending={pending}
        problem={problem?.message}
        onConfirm={() =>
          save(() => unlinkEvent(call.id), {
            notice: "Unlinked",
            done: () => router.push(`/sales/people/${call.personId}`),
          })
        }
      />
    </>
  );
}
