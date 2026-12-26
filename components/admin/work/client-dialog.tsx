"use client";

import { useState, useTransition } from "react";
import {
  Copy,
  KeyRound,
  MoreHorizontal,
  Plus,
  Send,
  UserMinus,
} from "lucide-react";
import { toast } from "sonner";

import {
  inviteProjectClient,
  removeProjectClient,
  resendClientLink,
  type ClientInvite,
} from "@/app/(admin)/tasks/client-actions";
import {
  ConfirmDialog,
  FormDialog,
  FormField,
} from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import { Face } from "@/components/admin/work/face";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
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

export type ClientBox = "clients" | "invite";

// One box lists the clients, the other sends an invite.
export function ClientDialog({
  projectId,
  projectName,
  clients,
  box,
  onBox,
}: {
  projectId: string;
  projectName: string;
  clients: ProjectClient[];
  box: ClientBox | null;
  onBox: (box: ClientBox | null) => void;
}) {
  const [sent, setSent] = useState<ClientInvite | null>(null);
  return (
    <FormDialog
      open={box !== null}
      onClose={() => {
        setSent(null);
        onBox(null);
      }}
      title={box === "invite" ? "Invite client" : `${projectName} clients`}
    >
      {box === "invite" ? (
        <InviteForm
          projectId={projectId}
          onCancel={() => onBox(clients.length ? "clients" : null)}
          onSent={(invite) => {
            setSent(invite);
            onBox("clients");
          }}
        />
      ) : (
        <>
          {sent ? <InviteSent invite={sent} /> : null}
          {clients.length ? (
            <ul className="-mx-2 divide-y divide-black/[0.06]">
              {clients.map((client) => (
                <ClientRow
                  key={client.id}
                  projectId={projectId}
                  client={client}
                  onLink={setSent}
                />
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">No clients yet.</p>
          )}
          <DialogFooter>
            <Button
              type="button"
              size="lg"
              onClick={() => {
                setSent(null);
                onBox("invite");
              }}
            >
              <Plus data-icon="inline-start" />
              Invite client
            </Button>
          </DialogFooter>
        </>
      )}
    </FormDialog>
  );
}

function InviteForm({
  projectId,
  onCancel,
  onSent,
}: {
  projectId: string;
  onCancel: () => void;
  onSent: (invite: ClientInvite) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [problem, setProblem] = useState("");
  const [sending, start] = useTransition();
  const ready = Boolean(name.trim() && email.trim());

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
    });

  return (
    <form
      className="grid gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (ready && !sending) send();
      }}
    >
      <FormField label="Name" htmlFor="client-name">
        <Input
          id="client-name"
          autoFocus
          autoComplete="off"
          maxLength={120}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="h-10 md:h-9"
        />
      </FormField>
      <FormField label="Email" htmlFor="client-email">
        <Input
          id="client-email"
          type="email"
          autoComplete="off"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="h-10 md:h-9"
        />
      </FormField>
      {problem ? <Problem>{problem}</Problem> : null}
      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={sending || !ready}>
          {sending ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <Send data-icon="inline-start" />
          )}
          Send invite
        </Button>
      </DialogFooter>
    </form>
  );
}

function InviteSent({ invite }: { invite: ClientInvite }) {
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
      <p className="min-w-0 flex-1 basis-52 break-words">
        {invite.sent
          ? `Email sent to ${invite.email}.`
          : `The email to ${invite.email} did not go out. Send them this link yourself.`}
      </p>
      <Button type="button" variant="outline" size="lg" onClick={copy}>
        <Copy data-icon="inline-start" />
        Copy link
      </Button>
    </div>
  );
}

const ago = (time: string) => {
  const since = timeAgo(time);
  if (since === "now") return "just now";
  return /^\d+[mhdw]$/.test(since) ? `${since} ago` : since;
};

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
    <li className="flex min-h-14 items-center gap-3 px-2 py-1.5 text-sm">
      <Face big name={client.name} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{client.name}</span>
        <span className="text-muted-foreground block truncate text-[13px]">
          {client.email}
        </span>
      </span>
      <span
        suppressHydrationWarning
        className="shrink-0 text-right text-[13px] tabular-nums"
      >
        <span className="block">
          {client.lastSeenAt
            ? `Opened ${ago(client.lastSeenAt)}`
            : "Not opened yet"}
        </span>
        <span className="text-muted-foreground block text-xs">
          {client.passwordSet
            ? "Password set"
            : client.invitedAt
              ? `Link sent ${ago(client.invitedAt)}`
              : "No link sent"}
        </span>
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
        <DropdownMenuContent align="end" className="min-w-56">
          <DropdownMenuItem onSelect={resend}>
            <KeyRound />
            {client.passwordSet
              ? "Send a new password link"
              : "Send the link again"}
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
