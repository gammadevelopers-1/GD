"use client";

import { useState, useTransition } from "react";
import { Ban, CircleCheck, Send, Trash2 } from "lucide-react";
import {
  setTeamMemberArchived,
  type InviteDraft,
} from "@/app/(admin)/team/actions";
import { ConfirmAction, Modal } from "@/components/admin/projects/modal";
import { DeleteMember } from "@/components/admin/team/delete-member";
import { InviteComposer } from "@/components/admin/team/invite-composer";
import { StateBadge } from "@/components/admin/team/team-list";
import type { TeamPerson } from "@/data/team";
import { formatDate } from "@/lib/projects/format";
import { BUTTON_SECONDARY, PANEL } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export function AccountPanel({
  person,
  draft,
  isSelf,
  back,
}: {
  person: TeamPerson;
  draft: InviteDraft;
  isSelf: boolean;
  back?: "/team" | "/employees";
}) {
  const [inviting, setInviting] = useState(false);
  const [switching, startSwitching] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const archived = person.state === "archived";

  return (
    <section className={cn(PANEL, "p-5")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-mono text-[9px] tracking-[0.16em] text-black/55 uppercase">
          Account
        </h2>
        <StateBadge state={person.state} />
      </div>

      <dl className="mt-4 space-y-2.5">
        <Row label="Email" value={person.email ?? "Not recorded"} />
        <Row label="Invited" value={stamp(person.invitedAt)} />
        <Row label="First signed in" value={stamp(person.activatedAt)} />
      </dl>

      <div className="mt-5 flex flex-wrap gap-2">
        {person.email && !archived ? (
          <Button
            variant="admin-secondary"
            size="none"
            type="button"
            onClick={() => setInviting(true)}
            className="h-9 text-xs md:h-8"
          >
            <Send className="size-3.5" />
            {person.activatedAt
              ? "Send a new password link"
              : person.invitedAt
                ? "Send the invitation again"
                : "Send invitation"}
          </Button>
        ) : null}

        {isSelf ? null : (
          <ConfirmAction
            label={
              <span className="inline-flex items-center gap-1.5">
                {archived ? (
                  <CircleCheck className="size-3.5" />
                ) : (
                  <Ban className="size-3.5" />
                )}
                {archived ? "Activate" : "Deactivate"}
              </span>
            }
            confirmLabel={archived ? "Activate" : "Deactivate"}
            question={
              archived
                ? `Activate ${person.fullName}? They can sign in again.`
                : `Deactivate ${person.fullName}? They are signed out and cannot sign in.`
            }
            pending={switching}
            className={cn(BUTTON_SECONDARY, "h-9 px-3 text-xs md:h-8")}
            onConfirm={() => {
              const data = new FormData();
              data.set("profileId", person.id);
              data.set("archived", archived ? "0" : "1");
              startSwitching(() => setTeamMemberArchived(data));
            }}
          />
        )}

        {isSelf ? null : (
          <Button
            variant="admin-danger"
            size="none"
            type="button"
            onClick={() => setConfirming(true)}
            className="h-9 px-3 text-xs md:h-8"
          >
            <Trash2 className="size-3.5" />
            Delete
          </Button>
        )}
      </div>

      <DeleteMember
        open={confirming}
        onClose={() => setConfirming(false)}
        member={person}
        back={back}
      />

      <Modal
        open={inviting}
        onClose={() => setInviting(false)}
        title={`Email ${person.fullName}`}
      >
        <InviteComposer draft={draft} onDone={() => setInviting(false)} />
      </Modal>
    </section>
  );
}

function stamp(value: string | null) {
  if (!value) return "Not yet";
  return formatDate(value.slice(0, 10));
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-[11.5px] text-black/60">{label}</dt>
      <dd className="min-w-0 truncate text-[12.5px] text-black/75">{value}</dd>
    </div>
  );
}
