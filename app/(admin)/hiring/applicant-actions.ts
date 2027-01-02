"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { getViewer, VIEW_ONLY } from "@/data/auth";
import type { HiringResult } from "@/data/hiring";
import {
  checkCvFile,
  LAHORE_ONLY,
  PAKISTAN_ONLY,
  parseAnswers,
  parseApplication,
  type SentAnswer,
} from "@/lib/hiring/fields";
import { refreshCampaign } from "@/lib/hiring/refresh";
import {
  CV_BUCKET,
  CV_LOST,
  cleanFileName,
  fileCv,
  isUploadedCv,
  NOT_A_CV,
  readUploadedCv,
  sniffCv,
  startCvUpload,
  sweepIncoming,
} from "@/lib/hiring/server";
import { isUuid } from "@/lib/projects/validation";
import {
  adminConfigured,
  adminRpc,
  removeStoragePaths,
} from "@/lib/supabase/admin";
import { canChange } from "@/lib/team/tabs";

// Adding someone who sent their CV another way, like WhatsApp (Ghulam,
// 1 Jan 2027). The same details, CV checks, Pakistan rule and Lahore rule as
// the careers page; no spam limit, no answer needed, and the role may be closed. Only
// people with Write on the Hiring tab, checked here and in the database.

const fail = (message: string) => ({ ok: false as const, message });

async function editor() {
  const viewer = await getViewer();
  return viewer && canChange(viewer, "hiring") ? viewer : null;
}

export async function startApplicantUpload(
  campaignId: string,
  size: number,
): Promise<HiringResult<{ path: string; url: string }>> {
  if (!(await editor())) return fail(VIEW_ONLY);
  if (!isUuid(campaignId)) return fail("That campaign was not found.");
  const problem = checkCvFile({ name: "", size: Number(size) || 0 });
  if (problem) return fail(problem);
  if (!adminConfigured()) return fail("The server is missing its keys.");
  const link = await startCvUpload();
  return link
    ? { ok: true, data: link }
    : fail("The upload could not start. Try again.");
}

const REFUSED: Record<string, string> = {
  abroad: PAKISTAN_ONLY,
  city: LAHORE_ONLY,
  denied: VIEW_ONLY,
  missing: "That campaign was not found.",
};

export async function addApplicant(input: {
  campaignId: string;
  fields: Record<string, string>;
  answers: SentAnswer[];
  upload: string;
  fileName: string;
}): Promise<HiringResult<{ id: string; updated: boolean }>> {
  const viewer = await editor();
  if (!viewer) return fail(VIEW_ONLY);
  const campaignId = String(input?.campaignId ?? "");
  if (!isUuid(campaignId)) return fail("That campaign was not found.");
  const parsed = parseApplication(input?.fields ?? {});
  if (!parsed.ok) return fail(parsed.error);
  if (!isUploadedCv(input?.upload)) return fail("Attach the CV.");
  if (!adminConfigured()) return fail("The server is missing its keys.");

  const bytes = await readUploadedCv(input.upload);
  if (!bytes?.byteLength) return fail(CV_LOST);
  const type = sniffCv(bytes);
  if (!type) {
    await removeStoragePaths(CV_BUCKET, [input.upload]);
    return fail(NOT_A_CV);
  }
  const path = await fileCv(campaignId, bytes, type, input.upload);
  if (!path) return fail("The CV could not be saved. Try again.");

  const person = parsed.value;
  const filed = await adminRpc(
    "app_hiring_add",
    {
      payload: {
        campaign_id: campaignId,
        added_by: viewer.id,
        full_name: person.fullName,
        email: person.email,
        phone: person.phone,
        city: person.city,
        link: person.link,
        note: person.note,
        answers: parseAnswers(input.answers),
        cv_path: path,
        cv_name: cleanFileName(String(input.fileName ?? "CV"), type),
        cv_size: bytes.byteLength,
        cv_type: type,
      },
    },
    viewer.id,
  );
  if (!filed.ok) {
    await removeStoragePaths(CV_BUCKET, [path]);
    const code = /hiring_(\w+)/.exec(filed.message)?.[1] ?? "";
    return fail(REFUSED[code] ?? "They could not be added. Try again.");
  }

  const result = filed.data as { id: string; replaced_cv: string | null };
  after(async () => {
    if (result.replaced_cv)
      await removeStoragePaths(CV_BUCKET, [result.replaced_cv]).catch(
        () => null,
      );
    await sweepIncoming().catch(() => null);
  });
  revalidatePath("/hiring");
  refreshCampaign(campaignId);
  return {
    ok: true,
    data: { id: result.id, updated: Boolean(result.replaced_cv) },
  };
}
