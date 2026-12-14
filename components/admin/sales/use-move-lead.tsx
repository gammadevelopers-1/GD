"use client";

import { useState } from "react";

import { moveLead } from "@/app/(admin)/sales/actions";
import { StageDialog, type Lead } from "@/components/admin/sales/stage-dialog";
import { useSave } from "@/components/admin/sales/use-save";
import { STAGE_LABEL, type Stage } from "@/lib/sales/stages";

export function useMoveLead(today: string) {
  const [asking, setAsking] = useState<{ lead: Lead; stage: Stage } | null>(
    null,
  );
  const { pending, save } = useSave();

  const move = (lead: Lead, stage: Stage) => {
    if (stage === lead.stage) return;
    if (stage === "sourced" || (stage === "meeting_done" && !lead.meeting))
      save(() => moveLead(lead.id, stage), {
        notice: `Moved to ${STAGE_LABEL[stage]}`,
        loud: true,
      });
    else setAsking({ lead, stage });
  };

  return {
    move,
    moving: pending,
    dialog: (
      <StageDialog
        lead={asking?.lead ?? null}
        stage={asking?.stage ?? null}
        today={today}
        onClose={() => setAsking(null)}
      />
    ),
  };
}
