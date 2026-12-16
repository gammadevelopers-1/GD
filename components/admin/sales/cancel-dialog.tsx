"use client";

import { cancelCall } from "@/app/(admin)/sales/actions";
import { Modal } from "@/components/admin/projects/modal";
import { Problem } from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import type { Call } from "@/lib/sales/types";

export function CancelDialog({
  call,
  open,
  onClose,
  onCancelled,
}: {
  call: Call;
  open: boolean;
  onClose: () => void;
  onCancelled: () => void;
}) {
  const { pending, problem, save } = useSave();

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={`Cancel the meeting with ${call.name || "this lead"}?`}
    >
      {problem ? <Problem className="mb-3">{problem.message}</Problem> : null}
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="admin-ghost"
          size="admin"
          onClick={onClose}
          className="text-[13px]! font-medium!"
        >
          Keep it
        </Button>
        <Button
          type="button"
          variant="admin-danger"
          size="admin"
          disabled={pending}
          onClick={() =>
            save(() => cancelCall(call.id, ""), {
              notice: "Meeting cancelled",
              done: onCancelled,
            })
          }
          className="px-4 text-[13px]! font-semibold!"
        >
          Cancel meeting
        </Button>
      </div>
    </Modal>
  );
}
