"use client";

import { setTemperature } from "@/app/(admin)/sales/actions";
import { useMoveLead } from "@/components/admin/sales/use-move-lead";
import { useSave } from "@/components/admin/sales/use-save";
import { FormSelect } from "@/components/common/form-select";
import { TONE_SOFT } from "@/lib/admin-ui";
import {
  STAGE_LABEL,
  STAGES,
  TEMPERATURE_LABEL,
  TEMPERATURE_TONE,
  TEMPERATURES,
  type Stage,
} from "@/lib/sales/stages";
import type { Person } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const PILL_SELECT =
  "h-9! w-auto gap-1.5 rounded-full border-black/10 bg-white px-3.5 text-[12.5px]! font-medium!";

export function StageControls({ person }: { person: Person }) {
  const { move, moving, dialog } = useMoveLead();
  const { pending, save } = useSave();
  const busy = moving || pending;

  return (
    <>
      <FormSelect
        ariaLabel="Stage"
        value={person.stage}
        disabled={busy}
        onValueChange={(value) => move(person, value as Stage)}
        triggerClassName={cn(PILL_SELECT, busy && "opacity-60")}
        options={STAGES.map((stage) => ({
          value: stage,
          label: STAGE_LABEL[stage],
        }))}
      />
      <FormSelect
        ariaLabel="Temperature"
        value={person.temperature}
        disabled={busy}
        onValueChange={(value) =>
          save(() => setTemperature(person.id, value), {
            notice: `Marked ${value}`,
            loud: true,
          })
        }
        triggerClassName={cn(
          PILL_SELECT,
          TONE_SOFT[TEMPERATURE_TONE[person.temperature]],
          busy && "opacity-60",
        )}
        options={TEMPERATURES.map((value) => ({
          value,
          label: TEMPERATURE_LABEL[value],
        }))}
      />
      {dialog}
    </>
  );
}
