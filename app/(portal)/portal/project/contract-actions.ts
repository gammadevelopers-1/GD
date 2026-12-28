"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { after } from "next/server";

import { getClientViewer } from "@/data/portal";
import { signingReady } from "@/lib/contracts/boldsign";
import {
  CONTRACT_NOTE_MAX,
  type ApprovalDevice,
} from "@/lib/contracts/contract";
import { askToSign } from "@/lib/contracts/signing";
import { pushNews } from "@/lib/notifications/push";
import { isUuid } from "@/lib/projects/validation";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };

const fail = (error: string) => ({ ok: false as const, error });

const short = (value: unknown, max = 80) =>
  typeof value === "string"
    ? value.trim().slice(0, max) || undefined
    : undefined;

export async function markOpened(revisionId: string): Promise<void> {
  if (!isUuid(revisionId) || !(await getClientViewer())) return;
  const supabase = await createClient();
  await supabase.rpc("app_contract_opened", { revision: revisionId });
}

export async function answerContract(
  revisionId: string,
  approved: boolean,
  note: string,
  seen: Pick<ApprovalDevice, "screen" | "timezone" | "language">,
): Promise<Result> {
  if (!(await getClientViewer()))
    return fail("Sign in again, then try once more.");
  if (!isUuid(revisionId)) return fail("That contract was not found.");
  const words = String(note ?? "").trim();
  if (words.length > CONTRACT_NOTE_MAX)
    return fail("That is too long. Put the long parts in a file in Resources.");

  const asked = await headers();
  const device: ApprovalDevice = {
    address: short(asked.get("x-forwarded-for")?.split(",")[0]),
    browser: short(asked.get("user-agent"), 400),
    screen: short(seen?.screen),
    timezone: short(seen?.timezone),
    language: short(seen?.language),
  };
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_contract_answer", {
    revision: revisionId,
    approved: approved === true,
    note: words,
    device,
  });
  if (error)
    return fail(
      error.code === "P0001"
        ? error.message
        : "Your answer was not saved. Try again.",
    );
  after(pushNews);
  if (approved && signingReady())
    after(async () => {
      await askToSign(revisionId);
    });
  revalidatePath("/portal/project/[projectId]", "layout");
  revalidatePath("/tasks/projects/[id]/contracts", "layout");
  return { ok: true };
}
