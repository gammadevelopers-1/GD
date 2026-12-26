"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { UserMinus, UserPlus, UsersRound } from "lucide-react";
import { toast } from "sonner";

import { setChatPerson } from "@/app/(admin)/chat/actions";
import { ConfirmDialog } from "@/components/admin/sales/controls";
import { Face } from "@/components/admin/work/face";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { ChatManage } from "@/lib/chat/channels";
import type { ChatRoomId } from "@/lib/chat/messages";
import type { ChatPerson } from "@/lib/chat/people";

const seenFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Karachi",
});

const lastSeen = (time: string | null) =>
  time ? seenFormat.format(new Date(time)) : null;

type Person = Pick<ChatPerson, "id" | "name" | "photo">;

export function PeopleList({
  crowd,
  me,
  room,
  title,
  manage,
}: {
  crowd: ChatPerson[];
  me: string;
  room: ChatRoomId;
  title: string;
  manage: ChatManage | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState<Person | null>(null);
  // Taken out just now, until the next check of who is here.
  const [gone, setGone] = useState<string[]>([]);
  const [busy, start] = useTransition();
  const removed = manage?.removed ?? [];
  const out = new Set([...gone, ...removed.map((person) => person.id)]);
  const people = crowd
    .filter((person) => !out.has(person.id))
    .sort((a, b) => Number(b.online) - Number(a.online));

  const change = (person: Person, allowed: boolean) =>
    start(async () => {
      const result = await setChatPerson(room, person.id, allowed).catch(
        () => null,
      );
      if (!result?.ok) {
        toast.error(result?.error ?? "The change was not saved. Try again.");
        return;
      }
      setGone((now) =>
        allowed ? now.filter((id) => id !== person.id) : [...now, person.id],
      );
      setLeaving(null);
      toast.success(`${person.name} ${allowed ? "added back" : "removed"}`);
      router.refresh();
    });

  // A Super Admin can open every chat, so only a channel's own list can drop one.
  const canRemove = (id: string) =>
    manage !== null &&
    id !== me &&
    (manage.ownList || !manage.superAdmins.includes(id));

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="max-md:h-10"
            aria-label={`${people.length} people in this chat`}
          >
            <UsersRound />
            {people.length}
            <span className="max-sm:hidden">
              {people.length === 1 ? "person" : "people"}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          collisionPadding={12}
          className="max-h-96 w-80 max-w-[calc(100vw-1.5rem)] overflow-y-auto p-2"
        >
          <ul>
            {people.map((person) => (
              <li
                key={person.id}
                className="flex min-h-10 items-center gap-2.5 px-2 text-sm"
              >
                <Face
                  big
                  name={person.name}
                  photo={person.photo}
                  online={person.online}
                />
                <span className="min-w-0 flex-1 truncate">
                  {person.id === me ? "You" : person.name}
                </span>
                <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                  {person.online ? "Online" : lastSeen(person.seenAt)}
                </span>
                {canRemove(person.id) ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${person.name}`}
                    title="Remove"
                    className="hover:bg-destructive/10 hover:text-destructive -mr-1 size-10 md:size-8"
                    onClick={() => {
                      setOpen(false);
                      setLeaving(person);
                    }}
                  >
                    <UserMinus />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          {removed.length ? (
            <section className="mt-2 border-t border-black/[0.07] pt-2">
              <h3 className="text-muted-foreground px-2 py-1 text-xs">
                Removed
              </h3>
              <ul>
                {removed.map((person) => (
                  <li
                    key={person.id}
                    className="flex min-h-10 items-center gap-2.5 px-2 text-sm"
                  >
                    <Face big name={person.name} photo={person.photo} />
                    <span className="text-muted-foreground min-w-0 flex-1 truncate">
                      {person.name}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`Add ${person.name} back`}
                      disabled={busy}
                      className="max-md:h-10"
                      onClick={() => change(person, true)}
                    >
                      <UserPlus />
                      Add back
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </PopoverContent>
      </Popover>
      <ConfirmDialog
        open={leaving !== null}
        onClose={() => setLeaving(null)}
        question={`Remove ${leaving?.name ?? ""} from ${title}?`}
        note={
          leaving && manage?.superAdmins.includes(leaving.id)
            ? "They stop getting alerts. A Super Admin can still open it."
            : "They can no longer read it or write in it. Their messages stay."
        }
        confirm="Remove"
        pending={busy}
        onConfirm={() => (leaving ? change(leaving, false) : null)}
      />
    </>
  );
}
