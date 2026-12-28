"use client";

import { useState, useTransition } from "react";
import { Ban, CircleCheck, KeyRound, Pencil, Send, Trash2 } from "lucide-react";

import {
  setTeamMemberArchived,
  type InviteDraft,
} from "@/app/(admin)/team/actions";
import { Modal } from "@/components/admin/projects/modal";
import { RowActions, type RowAction } from "@/components/admin/row-actions";
import { DeleteMember } from "@/components/admin/team/delete-member";
import { InviteComposer } from "@/components/admin/team/invite-composer";
import { Button } from "@/components/ui/button";
import type { TeamMember } from "@/data/team";

export type MemberState = "active" | "archived" | "";

export const MEMBER_STATES: { value: MemberState; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "archived", label: "Deactivated" },
  { value: "", label: "Everyone" },
];

export const inState = (member: TeamMember, state: MemberState) =>
  !state || (state === "archived") === (member.state === "archived");

// The same actions on Team and on Employees.
export function MemberActions({
  member,
  draft,
  isSelf,
  page,
}: {
  member: TeamMember;
  // null for an Admin, who can only open the person.
  draft: InviteDraft | null;
  isSelf: boolean;
  page: "/team" | "/employees";
}) {
  const [open, setOpen] = useState<"email" | "switch" | "delete" | null>(null);
  const [pending, start] = useTransition();
  const close = () => setOpen(null);
  const off = member.state === "archived";
  const word = off ? "Activate" : "Deactivate";
  const actions: RowAction[] = [
    { label: "Edit", icon: Pencil, href: `${page}/${member.id}` },
  ];
  if (draft && page === "/employees")
    actions.push({
      label: "Role and access",
      icon: KeyRound,
      href: `${page}/${member.id}?tab=access`,
    });
  if (draft && member.email && !off)
    actions.push({
      label: member.activatedAt ? "Send password link" : "Send invitation",
      icon: Send,
      run: () => setOpen("email"),
    });
  if (draft && !isSelf)
    actions.push({
      label: word,
      icon: off ? CircleCheck : Ban,
      run: () => setOpen("switch"),
    });
  if (draft && !isSelf && off)
    actions.push({
      label: "Delete",
      icon: Trash2,
      danger: true,
      run: () => setOpen("delete"),
    });

  return (
    <>
      <RowActions
        name={member.fullName}
        actions={actions}
        // Two icons would cover the state of the account on a phone.
        keep={actions.length > 1 ? 0 : 1}
        busy={pending}
      />

      <Modal
        open={open === "email"}
        onClose={close}
        title={`Email ${member.fullName}`}
      >
        {draft ? <InviteComposer draft={draft} onDone={close} /> : null}
      </Modal>

      <DeleteMember
        open={open === "delete"}
        onClose={close}
        member={member}
        back={page}
      />

      <Modal open={open === "switch"} onClose={close} title={word}>
        <p className="text-muted-foreground text-sm leading-6">
          {off
            ? `Activate ${member.fullName}? They can sign in again.`
            : `Deactivate ${member.fullName}? They are signed out and cannot sign in.`}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={close}
            className="h-10 md:h-8"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant={off ? "default" : "admin-danger"}
            onClick={() => {
              const data = new FormData();
              data.set("profileId", member.id);
              data.set("archived", off ? "0" : "1");
              close();
              start(() => setTeamMemberArchived(data));
            }}
            className="h-10 md:h-8"
          >
            {word}
          </Button>
        </div>
      </Modal>
    </>
  );
}
