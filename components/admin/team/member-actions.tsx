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
import {
  AccessMember,
  EditMember,
} from "@/components/admin/team/member-dialogs";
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

type Open = "edit" | "access" | "email" | "switch" | "delete";

// The same actions on Team, on Employees and on the page of an employee.
export function MemberActions({
  member,
  draft,
  isSelf,
  page,
  onEdit,
  head = false,
}: {
  member: TeamMember;
  // null for an Admin, who can only open the person.
  draft: InviteDraft | null;
  isSelf: boolean;
  page: "/team" | "/employees";
  // Without it Edit goes to the page of the employee.
  onEdit?: () => void;
  // At the top of their own page, where Access is a button with its name.
  head?: boolean;
}) {
  const [open, setOpen] = useState<Open | null>(null);
  const [pending, start] = useTransition();
  const close = () => setOpen(null);
  const off = member.state === "archived";
  const word = off ? "Activate" : "Deactivate";
  // The Super Admin opens everything, so there is nothing to give.
  const access = draft && member.role !== "owner";
  const actions: RowAction[] = [];
  if (draft || !head)
    actions.push({
      label: "Edit",
      icon: Pencil,
      ...(head
        ? { run: () => setOpen("edit") }
        : onEdit
          ? { run: onEdit }
          : { href: `/employees/${member.id}` }),
    });
  if (access && !head)
    actions.push({
      label: "Access",
      icon: KeyRound,
      run: () => setOpen("access"),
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
  if (draft && !isSelf)
    actions.push({
      label: "Delete",
      icon: Trash2,
      danger: true,
      run: () => setOpen("delete"),
    });

  return (
    <>
      {access && head ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => setOpen("access")}
          className="h-10 md:h-8"
        >
          <KeyRound />
          Access
        </Button>
      ) : null}
      <RowActions
        name={member.fullName}
        actions={actions}
        // Two icons would cover the state of the account on a phone.
        keep={actions.length > 1 ? 0 : 1}
        busy={pending}
      />

      {open === "edit" ? (
        <EditMember member={member} isSelf={isSelf} onClose={close} />
      ) : null}
      {open === "access" ? (
        <AccessMember member={member} onClose={close} />
      ) : null}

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
