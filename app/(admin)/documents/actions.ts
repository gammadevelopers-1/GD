"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import type { ActionResult } from "@/app/(admin)/tasks/actions";
import { mayChange, VIEW_ONLY } from "@/data/auth";
import { keepTags } from "@/data/company-tags";
import type { ChatFile } from "@/lib/chat/messages";
import {
  COMPANY_FILES_AT_ONCE,
  COMPANY_FILES_BUCKET,
  companyFolder,
} from "@/lib/company/files";
import { isUuid } from "@/lib/projects/validation";
import { removeStoragePaths } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const fail = (error: string) => ({ ok: false as const, error });

export async function addDocuments(
  files: (ChatFile & { title: string })[],
  tags: string[],
): Promise<ActionResult> {
  if (!(await mayChange("documents"))) return fail(VIEW_ONLY);
  const list = (Array.isArray(files) ? files : [])
    .slice(0, COMPANY_FILES_AT_ONCE)
    .filter((file) => companyFolder(String(file.path)) === "documents");
  if (!list.length) return fail("Pick a file first.");
  const kept = await keepTags(tags);
  if (!kept) return fail("The new tag was not saved. Try again.");
  const supabase = await createClient();
  const { error } = await supabase.from("app_company_documents").insert(
    list.map((file) => {
      const name = String(file.name || "File").slice(0, 200);
      return {
        title:
          String(file.title ?? "")
            .trim()
            .slice(0, 200) || name,
        tags: kept,
        path: file.path,
        name,
        type: String(file.type ?? "").slice(0, 120),
        size: Number(file.size) || 0,
      };
    }),
  );
  if (error) return fail("The documents were not added. Try again.");
  revalidatePath("/documents");
  return { ok: true };
}

export async function saveDocument(
  id: string,
  input: { title: string; tags: string[] },
): Promise<ActionResult> {
  if (!(await mayChange("documents"))) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That document was not found.");
  const title = String(input.title ?? "").trim();
  if (!title) return fail("Give it a title.");
  if (title.length > 200) return fail("That title is too long.");
  const tags = await keepTags(input.tags);
  if (!tags) return fail("The new tag was not saved. Try again.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_company_documents")
    .update({ title, tags })
    .eq("id", id)
    .select("id");
  if (error || !data.length)
    return fail("The document was not saved. Try again.");
  revalidatePath("/documents");
  return { ok: true };
}

export async function deleteDocument(id: string): Promise<ActionResult> {
  if (!(await mayChange("documents"))) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That document was not found.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_company_documents")
    .delete()
    .eq("id", id)
    .select("path");
  if (error) return fail("The document was not deleted. Try again.");
  const paths = data.map((file) => String(file.path));
  after(() => removeStoragePaths(COMPANY_FILES_BUCKET, paths));
  revalidatePath("/documents");
  return { ok: true };
}
