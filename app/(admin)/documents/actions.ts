"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import type { ActionResult } from "@/app/(admin)/tasks/actions";
import { getCompanyTags } from "@/data/company";
import { mayChange, VIEW_ONLY } from "@/data/auth";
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

const cleanTag = (tag: unknown) =>
  String(tag ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);

// Makes the tags that are new. "legal" is the same tag as "Legal".
async function keepTags(wanted: unknown) {
  const names = (Array.isArray(wanted) ? wanted : [])
    .slice(0, 20)
    .map(cleanTag)
    .filter(Boolean);
  const saved = await getCompanyTags();
  const kept = new Map(saved.map((name) => [name.toLowerCase(), name]));
  const fresh = names.filter((name) => {
    if (kept.has(name.toLowerCase())) return false;
    kept.set(name.toLowerCase(), name);
    return true;
  });
  if (fresh.length) {
    const supabase = await createClient();
    const { error } = await supabase
      .from("app_company_tags")
      .insert(fresh.map((name) => ({ name })));
    if (error) return null;
  }
  return [...new Set(names.map((name) => kept.get(name.toLowerCase())!))];
}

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

export async function addDocumentTag(tag: string): Promise<ActionResult> {
  if (!(await mayChange("documents"))) return fail(VIEW_ONLY);
  if (!cleanTag(tag)) return fail("Write the tag first.");
  if (!(await keepTags([tag])))
    return fail("The tag was not saved. Try again.");
  revalidatePath("/documents");
  return { ok: true };
}

export async function deleteDocumentTag(tag: string): Promise<ActionResult> {
  if (!(await mayChange("documents"))) return fail(VIEW_ONLY);
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_company_tag_delete", {
    tag: String(tag),
  });
  if (error) return fail("The tag was not deleted. Try again.");
  revalidatePath("/documents");
  return { ok: true };
}
