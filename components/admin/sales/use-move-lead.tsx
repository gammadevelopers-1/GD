"use client";

import { useState } from "react";

import { moveLead } from "@/app/(admin)/sales/actions";
import { StageDialog, type Lead } from "@/components/admin/sales/stage-dialog";
import { useSave } from "@/components/admin/sales/use-save";
import { STAGE_LABEL, type Stage } from "@/lib/sales/stages";

export function useMoveLead() {
  const [asking, setAsking] = useState<{ lead: Lead; stage: Stage } | null>(
    null,
  );
  const { pending, save } = useSave();

  const move = (lead: Lead, stage: Stage) => {
    if (stage === lead.stage) return;
    if (
      stage === "replied" ||
      stage === "meeting_booked" ||
      (stage === "meeting_done" && lead.meeting)
    )
      setAsking({ lead, stage });
    else
      save(() => moveLead(lead.id, stage), {
        notice: `Moved to ${STAGE_LABEL[stage]}`,
        loud: true,
      });
  };

  return {
    move,
    moving: pending,
    dialog: (
      <StageDialog
        lead={asking?.lead ?? null}
        stage={asking?.stage ?? null}
        onClose={() => setAsking(null)}
      />
    ),
  };
}
