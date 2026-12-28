"use client";

import { Check, CheckCheck } from "lucide-react";

import { Face } from "@/components/admin/work/face";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { ChatMessage } from "@/lib/chat/messages";
import type { ChatPerson } from "@/lib/chat/people";
import { cn } from "@/lib/utils";

export type SeenState = "sent" | "some" | "all";

const SEEN_LABEL: Record<SeenState, string> = {
  sent: "Sent, not seen yet",
  some: "Seen by some",
  all: "Seen by everyone",
};

// How far each person has read. Writing in the chat counts as reading it.
export function readUpTo(
  messages: (ChatMessage & { sending?: boolean })[],
  crowd: ChatPerson[],
) {
  const upTo = new Map(
    crowd.map((person) => [
      person.id,
      person.readAt ? Date.parse(person.readAt) : 0,
    ]),
  );
  for (const item of messages) {
    if (item.sending || item.activity || !item.authorId) continue;
    const at = upTo.get(item.authorId);
    const wrote = Date.parse(item.createdAt);
    if (at !== undefined && wrote > at) upTo.set(item.authorId, wrote);
  }
  return upTo;
}

// others: the people the message is for, without its writer.
export function seenState(
  message: ChatMessage,
  upTo: Map<string, number>,
  others: ChatPerson[],
): SeenState {
  const at = Date.parse(message.createdAt);
  const seen = others.filter((person) => (upTo.get(person.id) ?? 0) >= at);
  if (!seen.length) return "sent";
  return seen.length === others.length ? "all" : "some";
}

export function SeenTicks({
  state,
  onOpen,
  className,
}: {
  state: SeenState;
  onOpen: () => void;
  className?: string;
}) {
  const Icon = state === "sent" ? Check : CheckCheck;
  return (
    <button
      type="button"
      aria-label={SEEN_LABEL[state]}
      title={SEEN_LABEL[state]}
      onClick={onOpen}
      className={cn(
        "focus-visible:ring-gd-green/40 relative rounded outline-none after:absolute after:-inset-2 focus-visible:ring-2",
        state === "all" ? "text-gd-green-ink" : "text-black/45",
        className,
      )}
    >
      <Icon className="size-3.5" />
    </button>
  );
}

function People({
  title,
  people,
  me,
}: {
  title: string;
  people: ChatPerson[];
  me: string;
}) {
  if (!people.length) return null;
  return (
    <section>
      <h3 className="text-muted-foreground mb-1 text-xs font-medium">
        {title}
        <span className="ml-1.5 tabular-nums">{people.length}</span>
      </h3>
      <ul>
        {people.map((person) => (
          <li key={person.id} className="flex min-h-10 items-center gap-2.5">
            <Face big name={person.name} photo={person.photo} />
            <span className="min-w-0 flex-1 truncate font-medium">
              {person.id === me ? "You" : person.name}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MessageInfo({
  message,
  upTo,
  crowd,
  members,
  me,
  sent,
  onClose,
}: {
  message: ChatMessage | null;
  upTo: Map<string, number>;
  crowd: ChatPerson[];
  // The people the chat is for. Someone else can still have looked in.
  members: ChatPerson[];
  me: string;
  sent: string;
  onClose: () => void;
}) {
  const at = message ? Date.parse(message.createdAt) : 0;
  const saw = (person: ChatPerson) => (upTo.get(person.id) ?? 0) >= at;
  const readers = (list: ChatPerson[]) =>
    list.filter((person) => person.id !== message?.authorId);
  const seen = readers(crowd).filter(saw);
  const waiting = readers(members).filter((person) => !saw(person));
  return (
    <Dialog open={message !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[70dvh] gap-4 overflow-y-auto sm:max-w-sm"
      >
        <DialogTitle>Message info</DialogTitle>
        <p className="text-muted-foreground -mt-2 text-[13px] tabular-nums">
          Sent {sent}
        </p>
        <People title="Seen by" people={seen} me={me} />
        <People title="Not seen yet" people={waiting} me={me} />
      </DialogContent>
    </Dialog>
  );
}
