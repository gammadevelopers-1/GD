"use client";

import { useState, useTransition } from "react";
import { Copy, Eye, MoreHorizontal, Send, UserMinus } from "lucide-react";
import { toast } from "sonner";

import {
  inviteProjectClient,
  removeProjectClient,
  resendClientLink,
  type ClientInvite,
} from "@/app/(admin)/tasks/client-actions";
import { AheadLink } from "@/components/admin/ahead";
import {
  ConfirmDialog,
  FormDialog,
  FormField,
} from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import { Face } from "@/components/admin/work/face";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { ProjectClient } from "@/lib/clients/work";
import { timeAgo } from "@/lib/projects/format";

export function ClientDialog({
  projectId,
  projectName,
  clients,
  open,
  onClose,
}: {
  projectId: string;
  projectName: string;
  clients: ProjectClient[];
  open: boolean;
  onClose: () => void;
}) {
  return (
    <FormDialog open={open} onClose={onClose} title={`${projectName} client`}>
      <Clients projectId={projectId} clients={clients} />
    </FormDialog>
  );
}

function Clients({
  projectId,
  clients,
}: {
  projectId: string;
  clients: ProjectClient[];
}) {
  const [invite, setInvite] = useState<ClientInvite | null>(null);

  return (
    <div className="space-y-5">
      {clients.length ? (
        <ul className="-mx-2">
          {clients.map((client) => (
            <ClientRow
              key={client.id}
              projectId={projectId}
              client={client}
              onLink={setInvite}
            />
          ))}
        </ul>
      ) : null}
      {invite ? <InviteLink invite={invite} /> : null}
      <InviteForm
        projectId={projectId}
        first={!clients.length}
        onSent={setInvite}
      />
      <div className="border-t border-black/[0.07] pt-4">
        <Button asChild variant="ghost" size="lg" className="-ml-2.5">
          <AheadLink href={`/tasks/projects/${projectId}/client`}>
            <Eye data-icon="inline-start" />
            See what the client sees
          </AheadLink>
        </Button>
      </div>
    </div>
  );
}

function InviteForm({
  projectId,
  first,
  onSent,
}: {
  projectId: string;
  first: boolean;
  onSent: (invite: ClientInvite) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [problem, setProblem] = useState("");
  const [sending, start] = useTransition();

  const send = () =>
    start(async () => {
      setProblem("");
      const result = await inviteProjectClient(projectId, {
        name,
        email,
      }).catch(() => null);
      if (!result?.ok) {
        setProblem(result?.error ?? "The invite was not sent. Try again.");
        return;
      }
      if (result.data.sent) toast.success(`Invite sent to ${name.trim()}`);
      onSent(result.data);
      setName("");
      setEmail("");
    });

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!sending) send();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Name" htmlFor="client-name">
          <Input
            id="client-name"
            autoComplete="off"
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="h-10 md:h-8"
          />
        </FormField>
        <FormField label="Email" htmlFor="client-email">
          <Input
            id="client-email"
            type="email"
            autoComplete="off"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="h-10 md:h-8"
          />
        </FormField>
      </div>
      {problem ? <Problem>{problem}</Problem> : null}
      <Button
        type="submit"
        size="lg"
        disabled={sending || !name.trim() || !email.trim()}
      >
        {sending ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <Send data-icon="inline-start" />
        )}
        {first ? "Invite client" : "Invite another person"}
      </Button>
    </form>
  );
}

function InviteLink({ invite }: { invite: ClientInvite }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invite.link);
      toast.success("Link copied");
    } catch {
      toast.error("Copy was blocked by the browser.");
    }
  };
  return (
    <div className="bg-muted flex flex-wrap items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-[13px]">
      <p className="min-w-0 flex-1 basis-52">
        {invite.sent
          ? `Email sent to ${invite.email}. You can also send the link yourself.`
          : `The email to ${invite.email} did not go out. Send them this link yourself.`}
      </p>
      <Button type="button" variant="outline" size="lg" onClick={copy}>
        <Copy data-icon="inline-start" />
        Copy link
      </Button>
    </div>
  );
}

function ClientRow({
  projectId,
  client,
  onLink,
}: {
  projectId: string;
  client: ProjectClient;
  onLink: (invite: ClientInvite) => void;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, start] = useTransition();

  const resend = () =>
    start(async () => {
      const result = await resendClientLink(projectId, client.id).catch(
        () => null,
      );
      if (!result?.ok) {
        toast.error(result?.error ?? "The link was not sent. Try again.");
        return;
      }
      if (result.data.sent) toast.success(`New link sent to ${client.name}`);
      onLink(result.data);
    });

  const remove = () =>
    start(async () => {
      const result = await removeProjectClient(projectId, client.id).catch(
        () => null,
      );
      setAsking(false);
      if (result?.ok) toast.success(`${client.name} removed`);
      else
        toast.error(result?.error ?? "The client was not removed. Try again.");
    });

  return (
    <li className="flex min-h-12 items-center gap-3 px-2 text-sm">
      <Face big name={client.name} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{client.name}</span>
        <span className="text-muted-foreground block truncate text-[13px]">
          {client.email}
        </span>
      </span>
      <span
        suppressHydrationWarning
        className="text-muted-foreground shrink-0 text-xs tabular-nums"
      >
        {!client.joined
          ? "Not opened yet"
          : client.lastSeenAt
            ? `Seen ${timeAgo(client.lastSeenAt)}`
            : "Joined"}
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={busy}
            aria-label={`Options for ${client.name}`}
            className="-mr-1 size-10 md:size-8"
          >
            {busy ? <Spinner /> : <MoreHorizontal />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem onSelect={resend}>
            <Send />
            Send a new link
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => setAsking(true)}
          >
            <UserMinus />
            Remove
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        question={`Remove ${client.name}?`}
        note="They can no longer open this project or its chat. The messages stay."
        confirm="Remove"
        pending={busy}
        onConfirm={remove}
      />
    </li>
  );
}
