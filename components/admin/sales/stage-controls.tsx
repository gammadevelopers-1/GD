"use client";

import { setTemperature } from "@/app/(admin)/sales/actions";
import { useMoveLead } from "@/components/admin/sales/use-move-lead";
import { useSave } from "@/components/admin/sales/use-save";
import { Choose } from "@/components/admin/sales/controls";
import {
  STAGE_LABEL,
  STAGES,
  TEMPERATURE_LABEL,
  TEMPERATURES,
  type Stage,
} from "@/lib/sales/stages";
import type { Person } from "@/lib/sales/types";

export function StageControls({ person }: { person: Person }) {
  const { move, moving, dialog } = useMoveLead();
  const { pending, save } = useSave();
  const busy = moving || pending;

  return (
    <>
      <Choose
        label="Stage"
        className="w-auto"
        value={person.stage}
        disabled={busy}
        onChange={(value) => move(person, value as Stage)}
        options={STAGES.map((stage) => ({
          value: stage,
          label: STAGE_LABEL[stage],
        }))}
      />
      <Choose
        label="Temperature"
        className="w-auto"
        value={person.temperature}
        disabled={busy}
        onChange={(value) =>
          save(() => setTemperature(person.id, value), {
            notice: `Marked ${value}`,
            loud: true,
          })
        }
        options={TEMPERATURES.map((value) => ({
          value,
          label: TEMPERATURE_LABEL[value],
        }))}
      />
      {dialog}
    </>
  );
}
