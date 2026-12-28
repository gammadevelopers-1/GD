"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { deleteChannel, saveChannel } from "@/app/(admin)/chat/actions";
import {
  Choose,
  ConfirmDialog,
  FormDialog,
  FormField,
} from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import { Face } from "@/components/admin/work/face";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  CHANNEL_NAME_MAX,
  type ChannelPerson,
  type ChatChannel,
} from "@/lib/chat/channels";
import { roomHref } from "@/lib/chat/messages";
import { cn } from "@/lib/utils";

type ClientHome = { id: string; name: string };

export function ChannelDialog({
  open,
  onClose,
  accounts,
  me,
  channel,
  clients = [],
}: {
  open: boolean;
  onClose: () => void;
  accounts: ChannelPerson[];
  me: string;
  channel?: ChatChannel;
  // Projects with a client, who can be in a new channel too.
  clients?: ClientHome[];
}) {
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={channel ? "Edit channel" : "New channel"}
    >
      <ChannelForm
        accounts={accounts}
        me={me}
        channel={channel}
        clients={clients}
        onDone={onClose}
      />
    </FormDialog>
  );
}

function ChannelForm({
  accounts,
  me,
  channel,
  clients,
  onDone,
}: {
  accounts: ChannelPerson[];
  me: string;
  channel?: ChatChannel;
  clients: ClientHome[];
  onDone: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(channel?.name ?? "");
  const [people, setPeople] = useState(channel?.people ?? [me]);
  const [home, setHome] = useState("");
  const [problem, setProblem] = useState("");
  const [saving, start] = useTransition();

  const save = () =>
    start(async () => {
      setProblem("");
      const result = await saveChannel(
        channel?.id ?? null,
        name,
        people,
        home || null,
      ).catch(() => null);
      if (!result?.ok) {
        setProblem(result?.error ?? "The channel was not saved. Try again.");
        return;
      }
      toast.success(channel ? "Saved" : `${name.trim()} added`);
      onDone();
      if (channel) router.refresh();
      else router.push(roomHref(result.data.id));
    });

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim() && !saving) save();
      }}
    >
      <FormField label="Name" htmlFor="channel-name">
        <Input
          id="channel-name"
          autoFocus
          autoComplete="off"
          placeholder="Sales"
          maxLength={CHANNEL_NAME_MAX}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="h-10 md:h-8"
        />
      </FormField>
      {clients.length ? (
        <FormField label="Client">
          <Choose
            label="Client"
            value={home}
            onChange={setHome}
            options={[
              { value: "", label: "No client, only the team" },
              ...clients.map((project) => ({
                value: project.id,
                label: `${project.name} client`,
              })),
            ]}
          />
        </FormField>
      ) : null}
      <fieldset>
        <legend className="mb-2 text-sm font-medium">
          {home || channel?.project ? "Who from the team" : "Who is in it"}
        </legend>
        <ul className="-mx-2 max-h-72 overflow-y-auto">
          {accounts.map((person) => (
            <li key={person.id}>
              <label
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm md:min-h-10",
                  person.hasChat
                    ? "cursor-pointer hover:bg-black/[0.04]"
                    : "text-muted-foreground",
                )}
              >
                <Checkbox
                  checked={person.hasChat && people.includes(person.id)}
                  disabled={!person.hasChat}
                  onCheckedChange={(on) =>
                    setPeople(
                      on
                        ? [...people, person.id]
                        : people.filter((id) => id !== person.id),
                    )
                  }
                />
                <Face big name={person.name} photo={person.photo} />
                <span className="min-w-0 flex-1 truncate">
                  {person.id === me ? `${person.name} (you)` : person.name}
                </span>
                {person.hasChat ? null : (
                  <span className="shrink-0 text-xs">No chat access</span>
                )}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      {problem ? <Problem>{problem}</Problem> : null}
      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={saving || !name.trim()}>
          {saving ? <Spinner data-icon="inline-start" /> : null}
          {channel ? "Save" : "Add channel"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ChannelMenu({
  channel,
  accounts,
  me,
}: {
  channel: ChatChannel;
  accounts: ChannelPerson[];
  me: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<"edit" | "delete" | null>(null);
  const [busy, start] = useTransition();
  const close = () => setOpen(null);

  const remove = () =>
    start(async () => {
      const result = await deleteChannel(channel.id).catch(() => null);
      if (!result?.ok) {
        toast.error(result?.error ?? "The channel was not deleted. Try again.");
        return;
      }
      toast.success(`${channel.name} deleted`);
      router.replace("/chat");
    });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={`Options for ${channel.name}`}
            className="size-10 md:size-8"
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-40">
          <DropdownMenuItem onSelect={() => setOpen("edit")}>
            <Pencil />
            Name and people
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => setOpen("delete")}
          >
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ChannelDialog
        open={open === "edit"}
        onClose={close}
        accounts={accounts}
        me={me}
        channel={channel}
      />
      <ConfirmDialog
        open={open === "delete"}
        onClose={close}
        question={`Delete ${channel.name}?`}
        note="All its messages and files are deleted for everyone."
        confirm="Delete"
        pending={busy}
        onConfirm={remove}
      />
    </>
  );
}
