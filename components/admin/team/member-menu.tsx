"use client";

import { useState, useTransition } from "react";
import {
  Ban,
  CircleCheck,
  EllipsisVertical,
  Pencil,
  Send,
  Trash2,
} from "lucide-react";
import {
  setTeamMemberArchived,
  type InviteDraft,
} from "@/app/(admin)/team/actions";
import { HoverLink } from "@/components/admin/link-wait";
import { Modal } from "@/components/admin/projects/modal";
import { DeleteMember } from "@/components/admin/team/delete-member";
import { InviteComposer } from "@/components/admin/team/invite-composer";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import type { TeamMember } from "@/data/team";

export function MemberMenu({
  member,
  draft,
  isSelf,
}: {
  member: TeamMember;
  draft: InviteDraft;
  isSelf: boolean;
}) {
  const [open, setOpen] = useState<"email" | "switch" | "delete" | null>(null);
  const [pending, start] = useTransition();
  const close = () => setOpen(null);
  const off = member.state === "archived";
  const word = off ? "Activate" : "Deactivate";

  return (
    <>
      {off && !isSelf ? (
        <Button
          type="button"
          variant="admin-icon-danger"
          size="none"
          aria-label={`Delete ${member.fullName}`}
          title="Delete"
          onClick={() => setOpen("delete")}
          className="size-10 md:size-8"
        >
          <Trash2 className="size-4" />
        </Button>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={pending}
            aria-label={`Options for ${member.fullName}`}
            className="size-10 md:size-8"
          >
            {pending ? <Spinner /> : <EllipsisVertical />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem asChild className="max-md:h-11">
            <HoverLink href={`/team/${member.id}`} mark={false}>
              <Pencil />
              Edit
            </HoverLink>
          </DropdownMenuItem>
          {member.email && !off ? (
            <DropdownMenuItem
              className="max-md:h-11"
              onSelect={() => setOpen("email")}
            >
              <Send />
              {member.activatedAt ? "Send password link" : "Send invitation"}
            </DropdownMenuItem>
          ) : null}
          {isSelf ? null : (
            <DropdownMenuItem
              className="max-md:h-11"
              onSelect={() => setOpen("switch")}
            >
              {off ? <CircleCheck /> : <Ban />}
              {word}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Modal
        open={open === "email"}
        onClose={close}
        title={`Email ${member.fullName}`}
      >
        <InviteComposer draft={draft} onDone={close} />
      </Modal>

      <DeleteMember
        open={open === "delete"}
        onClose={close}
        member={member}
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
