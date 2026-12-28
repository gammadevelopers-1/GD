"use server";

import { randomUUID } from "node:crypto";

import type { ActionResult } from "@/app/(admin)/tasks/actions";
import { getViewer, VIEW_ONLY } from "@/data/auth";
import { COMPANY_FILES_BUCKET, type CompanyFolder } from "@/lib/company/files";
import { TOO_BIG, UPLOAD_MAX } from "@/lib/files/limit";
import { createClient } from "@/lib/supabase/server";
import { canChange } from "@/lib/team/tabs";

const fail = (error: string) => ({ ok: false as const, error });

// The browser sends the file straight to storage with the link from here.
export async function startCompanyUpload(
  folder: CompanyFolder,
  file: { name: string; size: number },
): Promise<ActionResult<{ path: string; url: string }>> {
  const viewer = await getViewer();
  if (!viewer) return fail("Sign in again, then try once more.");
  if (folder !== "portfolio" && folder !== "documents")
    return fail("That page was not found.");
  if (!canChange(viewer, folder)) return fail(VIEW_ONLY);
  if (!file.size) return fail(`${file.name} is empty.`);
  if (file.size > UPLOAD_MAX) return fail(TOO_BIG);
  const safe =
    String(file.name)
      .replace(/[^\w.-]+/g, "_")
      .slice(-80) || "file";
  const path = `${folder}/${viewer.id}/${randomUUID()}-${safe}`;
  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from(COMPANY_FILES_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) return fail("The upload could not start. Try again.");
  return { ok: true, data: { path, url: data.signedUrl } };
}
