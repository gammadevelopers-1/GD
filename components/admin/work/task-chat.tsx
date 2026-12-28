"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, UserPlus } from "lucide-react";

import {
  loadEarlierTaskMessages,
  loadTaskMessages,
  sendTaskMessage,
} from "@/app/(admin)/tasks/actions";
import { markChatRead } from "@/app/(admin)/chat/actions";
import { WriteOnly } from "@/components/admin/can-change";
import { ChatRoom } from "@/components/admin/chat/chat-room";
import { Face } from "@/components/admin/work/face";
import { PersonName } from "@/components/admin/work/pickers";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { ChatPerson } from "@/lib/chat/people";
import {
  TASK_MESSAGES_PAGE,
  type TaskMessage,
  type WorkPerson,
} from "@/lib/work/tasks";
import type { SearchScope } from "@/lib/hooks/use-search-scope";

export type ChatMember = {
  id: string;
  name: string;
  role: string | null;
  linked: boolean;
  photo: string | null;
};

const newsKey = (message: TaskMessage) =>
  message.activity
    ? `${message.id}@${message.changedAt}`
    : message.deleted
      ? `${message.id}/gone`
      : message.files.length
        ? `${message.id}/files`
        : null;

export function TaskChat({
  taskId,
  me,
  owner,
  onTask,
  linked,
  initial,
  members,
  people,
  fixedIds,
  extraIds,
  onExtras,
  scope,
  className,
}: {
  taskId: string;
  me: string;
  owner: boolean;
  onTask: boolean;
  linked: boolean;
  initial: TaskMessage[];
  members: ChatMember[];
  people: WorkPerson[];
  fixedIds: string[];
  extraIds: string[];
  onExtras: (ids: string[]) => void;
  scope?: SearchScope;
  className?: string;
}) {
  const router = useRouter();
  // Update lines and files already on screen.
  const [seenUpdates] = useState(() => new Set(initial.map(newsKey)));
  // When someone else changes the task (status, files, links, keys) or a file is
  // sent here, reload the page around the chat so Resources shows it too.
  const load = useCallback(
    async (since: string | null) => {
      const fresh = await loadTaskMessages(taskId, since);
      let news = false;
      for (const message of fresh) {
        const key = newsKey(message);
        if (!key || seenUpdates.has(key)) continue;
        seenUpdates.add(key);
        if (!message.activity || message.authorId !== me) news = true;
      }
      if (news) router.refresh();
      return fresh;
    },
    [taskId, me, router, seenUpdates],
  );
  // Faces before the first check of who is here comes back.
  const [firstCrowd] = useState<ChatPerson[]>(() =>
    people.flatMap((person) =>
      person.profileId
        ? {
            id: person.profileId,
            name: person.name,
            photo: person.photo ?? null,
            seenAt: null,
            online: false,
            typing: false,
            readAt: null,
          }
        : [],
    ),
  );
  const loadEarlier = useCallback(
    (before: string) => loadEarlierTaskMessages(taskId, before),
    [taskId],
  );
  const markRead = useCallback(() => markChatRead(taskId), [taskId]);

  return (
    <ChatRoom
      title="Chat"
      room={taskId}
      me={me}
      owner={owner}
      open={onTask}
      initial={initial}
      hasEarlier={initial.length >= TASK_MESSAGES_PAGE}
      load={load}
      loadEarlier={loadEarlier}
      scope={scope}
      sendMessage={(draft) => sendTaskMessage(taskId, draft)}
      markRead={markRead}
      className={className}
      crowd={firstCrowd}
      memberIds={people
        .filter((person) => members.some((member) => member.id === person.id))
        .flatMap((person) => person.profileId ?? [])}
      people={(crowd) => (
        <>
          <div className="flex min-w-0 -space-x-1.5">
            {members.map((member) => {
              const profileId = people.find(
                (person) => person.id === member.id,
              )?.profileId;
              const account = crowd.find((person) => person.id === profileId);
              return (
                <Tooltip key={member.id}>
                  <TooltipTrigger asChild>
                    <span tabIndex={0} className="rounded-full">
                      <Face
                        big
                        name={member.name}
                        linked={member.linked}
                        photo={account?.photo ?? member.photo}
                        online={account?.online}
                        className="ring-muted ring-2"
                      />
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    {[
                      member.name,
                      member.role,
                      account?.online ? "online" : null,
                      member.linked ? null : "no account, no alerts",
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </TooltipContent>
                </Tooltip>
              );
            })}
          </div>
          <WriteOnly>
            <ChatPeople
              people={people}
              members={members}
              fixedIds={fixedIds}
              extraIds={extraIds}
              onExtras={onExtras}
            />
          </WriteOnly>
        </>
      )}
      locked={
        <div className="grid flex-1 place-items-center px-6 py-10 text-center">
          <div className="space-y-2">
            <Lock className="mx-auto size-5 text-black/55" />
            <p className="text-sm text-black/60">
              Only people on this task can see the chat.
            </p>
            {linked ? null : (
              <p className="text-xs text-black/55">
                Your account is not linked to a name yet.
              </p>
            )}
          </div>
        </div>
      }
    />
  );
}

function ChatPeople({
  people,
  members,
  fixedIds,
  extraIds,
  onExtras,
}: {
  people: WorkPerson[];
  members: ChatMember[];
  fixedIds: string[];
  extraIds: string[];
  onExtras: (ids: string[]) => void;
}) {
  const roleOf = (id: string) =>
    members.find((member) => member.id === id)?.role ?? null;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label="People in this chat"
        >
          <UserPlus />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={12} className="w-64 p-0">
        <Command>
          <CommandInput placeholder="Add someone to the chat" />
          <CommandList>
            <CommandEmpty>No one found</CommandEmpty>
            <CommandGroup>
              {people.map((person) => {
                const fixed = fixedIds.includes(person.id);
                const inChat = fixed || extraIds.includes(person.id);
                return (
                  <CommandItem
                    key={person.id}
                    value={person.name}
                    disabled={fixed}
                    data-checked={inChat}
                    onSelect={() =>
                      onExtras(
                        inChat
                          ? extraIds.filter((id) => id !== person.id)
                          : [...extraIds, person.id],
                      )
                    }
                  >
                    <PersonName person={person} />
                    {fixed ? (
                      <span className="text-muted-foreground text-xs">
                        {roleOf(person.id)}
                      </span>
                    ) : null}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
