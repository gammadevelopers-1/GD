"use client";

import { cancelCall } from "@/app/(admin)/sales/actions";
import { ConfirmDialog } from "@/components/admin/sales/controls";
import { useSave } from "@/components/admin/sales/use-save";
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
    <ConfirmDialog
      open={open}
      onClose={onClose}
      question={`Cancel the meeting with ${call.name || "this lead"}?`}
      cancel="Keep it"
      confirm="Cancel meeting"
      pending={pending}
      problem={problem?.message}
      onConfirm={() =>
        save(() => cancelCall(call.id, ""), {
          notice: "Meeting cancelled",
          done: onCancelled,
        })
      }
    />
  );
}
