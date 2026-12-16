"use client";

import { useState } from "react";

import { cancelCall } from "@/app/(admin)/sales/actions";
import { Modal } from "@/components/admin/projects/modal";
import { Problem } from "@/components/admin/sales/parts";
import { TextField } from "@/components/admin/sales/person-fields";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import type { Call, GoogleStatus } from "@/lib/sales/types";

export function whoIsTold(
  call: Call,
  google: GoogleStatus,
  host: string | null,
) {
  const inbox = google?.email ?? host;
  const lead = call.name || "The lead";
  if (!inbox) return null;
  if (!google) return `${inbox} gets an email. ${lead} is not told.`;
  return call.email
    ? `${inbox} gets an email, and Google Calendar tells ${call.email}.`
    : `${inbox} gets an email. ${lead} has no email, so Google cannot tell them.`;
}

export function CancelDialog({
  call,
  open,
  told,
  onClose,
  onCancelled,
}: {
  call: Call;
  open: boolean;
  told: string | null;
  onClose: () => void;
  onCancelled: () => void;
}) {
  const [reason, setReason] = useState("");
  const { pending, problem, save } = useSave();

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Cancel the meeting with ${call.name || "this lead"}`}
    >
      <form
        className="space-y-3.5"
        onSubmit={(event) => {
          event.preventDefault();
          save(() => cancelCall(call.id, reason), {
            notice: "Meeting cancelled",
            done: onCancelled,
          });
        }}
      >
        <TextField
          id="cancel-reason"
          label="Reason"
          value={reason}
          onChange={setReason}
          placeholder="Optional"
          maxLength={500}
          autoFocus
        />
        {told ? <p className="text-[12.5px] text-black/55">{told}</p> : null}
        {problem ? <Problem>{problem.message}</Problem> : null}
        <div className="flex justify-end gap-2 pt-1">
          <Button
            type="button"
            variant="admin-ghost"
            size="admin-lg"
            onClick={onClose}
            className="text-[13px]! font-medium!"
          >
            Keep it
          </Button>
          <Button
            type="submit"
            variant="admin-danger"
            size="admin-lg"
            disabled={pending}
            className="px-4 text-[13px]! font-semibold!"
          >
            Cancel meeting
          </Button>
        </div>
      </form>
    </Modal>
  );
}
