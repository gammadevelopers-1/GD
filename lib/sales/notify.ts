import "server-only";

import type { BuiltEmail } from "@/lib/booking/email";
import { buildCallEmail, mail, type CallEmailKind } from "@/lib/sales/email";
import type { PushResult, SyncChange } from "@/lib/sales/google";
import type { Call } from "@/lib/sales/types";
import { adminRpc } from "@/lib/supabase/admin";

type Claim = { kind: CallEmailKind; before: string | null };

export async function mailTeam(callId: string, email: BuiltEmail) {
  const result = await adminRpc("app_sales_meeting_inboxes", {
    target: callId,
  });
  const inboxes =
    result.ok && Array.isArray(result.data)
      ? (result.data as unknown[]).filter(
          (item): item is string => typeof item === "string" && item !== "",
        )
      : [];
  return mail(inboxes, email);
}

function inviteLine(call: Call, pushed: PushResult, moved: boolean) {
  const name = call.name || "The lead";
  if (pushed.refused)
    return `Google Calendar refused ${pushed.refused}, so no invite went to ${name}. Check the email on their page.`;
  if (!call.email) return `${name} has no email, so no invite went to them.`;
  return moved
    ? `Google Calendar sent the new time to ${call.email}.`
    : `Google Calendar sent the invite to ${call.email}.`;
}

export async function tellPushed(
  call: Call,
  pushed: PushResult,
  context: {
    origin: string | null;
    timezone: string;
    reason?: string | null;
    invite?: boolean;
  },
) {
  const kind = pushed.ok ? "confirmed" : "failed";
  const claim = await adminRpc("app_sales_claim_email", {
    target: call.id,
    kind,
  });
  const claimed = claim.ok ? (claim.data as Claim | null) : null;
  if (!claimed) return;

  const lines = pushed.ok
    ? [
        context.invite === false
          ? null
          : inviteLine(call, pushed, claimed.kind === "moved"),
      ]
    : [
        `Google Calendar said: ${pushed.problem}`,
        `${call.name || "The lead"} got no invite. Open the meeting and press Try again.`,
      ];
  const sent = await mailTeam(
    call.id,
    buildCallEmail(claimed.kind, {
      call: { ...call, meetUrl: pushed.meetUrl },
      origin: context.origin,
      timezone: context.timezone,
      reason: context.reason,
      lines,
    }),
  );
  if (!sent)
    await adminRpc("app_sales_unclaim_email", {
      target: call.id,
      kind,
      before: claimed.before,
    });
}

export async function tellCancelled(
  call: Call,
  dropped: { ok: boolean; problem: string | null },
  context: { origin: string | null; timezone: string; reason?: string | null },
) {
  await mailTeam(
    call.id,
    buildCallEmail("cancelled", {
      call,
      origin: context.origin,
      timezone: context.timezone,
      reason: context.reason,
      lines: [
        dropped.ok
          ? null
          : `Google Calendar could not remove it: ${dropped.problem} Remove it there by hand.`,
      ],
    }),
  );
}

export function tellSynced(origin: string | null) {
  return async (call: Call, change: SyncChange, timezone: string) => {
    if (change.kind === "pushed")
      return tellPushed(call, change.result, { origin, timezone });
    if (change.kind === "moved")
      return tellPushed(
        { ...call, startsAt: change.startsAt, endsAt: change.endsAt },
        { ok: true, meetUrl: call.meetUrl, problem: null, refused: null },
        { origin, timezone, reason: "Moved in Google Calendar", invite: false },
      );
    return tellCancelled(
      call,
      { ok: true, problem: null },
      { origin, timezone, reason: "Removed in Google Calendar" },
    );
  };
}
