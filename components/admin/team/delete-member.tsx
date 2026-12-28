"use client";

import { useActionState } from "react";
import { deleteTeamMember } from "@/app/(admin)/team/actions";
import { Modal } from "@/components/admin/projects/modal";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { TeamMember } from "@/data/team";
import { IDLE_FORM } from "@/lib/projects/form-state";

export function DeleteMember({
  open,
  onClose,
  member,
  back = "/team",
}: {
  open: boolean;
  onClose: () => void;
  member: Pick<TeamMember, "id" | "fullName">;
  // The list to go back to.
  back?: "/team" | "/employees";
}) {
  const [state, remove, removing] = useActionState(deleteTeamMember, IDLE_FORM);

  return (
    <Modal open={open} onClose={onClose} title="Delete">
      <form action={remove}>
        <input type="hidden" name="profileId" value={member.id} />
        <input type="hidden" name="force" value="1" />
        <input type="hidden" name="back" value={back} />
        <p className="text-muted-foreground text-sm leading-6">
          Delete {member.fullName}? This cannot be undone.
        </p>
        {state.status === "error" ? (
          <p role="alert" className="text-destructive mt-2 text-[13px]">
            {state.message}
          </p>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="h-10 md:h-8"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="admin-danger"
            disabled={removing}
            className="h-10 md:h-8"
          >
            {removing ? <Spinner data-icon="inline-start" /> : null}
            Delete
          </Button>
        </div>
      </form>
    </Modal>
  );
}
