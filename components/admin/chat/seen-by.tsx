"use client";

import { Check } from "lucide-react";

import { Face } from "@/components/admin/work/face";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { ChatMessage } from "@/lib/chat/messages";
import type { ChatPerson } from "@/lib/chat/people";
import { timeAgo } from "@/lib/projects/format";

const STACK = 5;

// Each person's face goes under the last message they have seen.
export function seenPlaces(
  messages: (ChatMessage & { sending?: boolean })[],
  crowd: ChatPerson[],
  me: string,
) {
  const written = messages.filter((item) => !item.activity && !item.sending);
  const faces = new Map<string, ChatPerson[]>();
  let furthest = -1;
  for (const person of crowd) {
    if (person.id === me) continue;
    const read = person.readAt ? Date.parse(person.readAt) : 0;
    const at = written.findLastIndex(
      (item) =>
        item.authorId === person.id || Date.parse(item.createdAt) <= read,
    );
    furthest = Math.max(furthest, at);
    if (at < 0 || written[at].authorId === person.id) continue;
    const id = written[at].id;
    faces.set(id, [...(faces.get(id) ?? []), person]);
  }
  const newest = written.at(-1);
  const sentOnly =
    newest && newest.authorId === me && furthest < written.length - 1
      ? newest.id
      : null;
  return { faces, sentOnly };
}

export function SentMark() {
  return (
    <span className="text-muted-foreground mt-1 flex items-center gap-1 px-1 text-[11px]">
      <Check className="size-3" />
      Sent
    </span>
  );
}

export function SeenBy({ people }: { people: ChatPerson[] }) {
  const names = people.map((person) => person.name).join(", ");
  const rest = people.length - STACK;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Seen by ${names}`}
          title={`Seen by ${names}`}
          className="focus-visible:ring-gd-green/40 relative mt-1 flex items-center self-end rounded-full outline-none after:absolute after:-inset-2 focus-visible:ring-2"
        >
          <span className="flex -space-x-1">
            {people.slice(0, STACK).map((person) => (
              <Face
                key={person.id}
                name={person.name}
                photo={person.photo}
                className="ring-background motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-75 ring-2"
              />
            ))}
          </span>
          {rest > 0 ? (
            <span className="text-muted-foreground ml-1 text-[11px] tabular-nums">
              +{rest}
            </span>
          ) : null}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 p-2">
        <p className="text-muted-foreground px-2 pt-1 pb-1.5 text-xs font-medium">
          Seen by
        </p>
        <ul className="max-h-60 overflow-y-auto">
          {people.map((person) => (
            <li
              key={person.id}
              className="flex min-h-9 items-center gap-2.5 px-2"
            >
              <Face big name={person.name} photo={person.photo} />
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
                {person.name}
              </span>
              {person.readAt ? (
                <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                  {timeAgo(person.readAt)}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
