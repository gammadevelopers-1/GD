"use client";

import { setApplicationStatus } from "@/app/(admin)/hiring/actions";
import { Choose } from "@/components/admin/sales/controls";
import { ToneBadge } from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import type { ApplicationRow } from "@/data/hiring";
import { STATUSES, type ApplicationStatus } from "@/lib/hiring/fields";

const TONE: Record<
  ApplicationStatus,
  "ok" | "warning" | "danger" | "info" | "muted"
> = {
  new: "info",
  shortlisted: "warning",
  interview: "warning",
  rejected: "muted",
  hired: "ok",
};

export function StatusPick({
  row,
  canSetStatus,
}: {
  row: Pick<ApplicationRow, "id" | "status" | "fullName">;
  canSetStatus: boolean;
}) {
  const { pending, save } = useSave();
  if (!canSetStatus)
    return (
      <ToneBadge tone={TONE[row.status]}>
        {STATUSES.find((status) => status.value === row.status)?.label}
      </ToneBadge>
    );
  return (
    <Choose
      label={`Status of ${row.fullName}`}
      value={row.status}
      disabled={pending}
      onChange={(status) =>
        save(() => setApplicationStatus(row.id, status), { loud: true })
      }
      options={STATUSES.map((status) => ({ ...status }))}
    />
  );
}
