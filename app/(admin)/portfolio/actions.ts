"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import type { ActionResult } from "@/app/(admin)/tasks/actions";
import { getPortfolioFiles } from "@/data/company";
import { getViewer, mayChange, VIEW_ONLY } from "@/data/auth";
import type { ChatFile } from "@/lib/chat/messages";
import {
  COMPANY_FILES_AT_ONCE,
  COMPANY_FILES_BUCKET,
  companyFolder,
  loginText,
  readLogin,
  type DemoLogin,
} from "@/lib/company/files";
import { isUuid } from "@/lib/projects/validation";
import { removeStoragePaths } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { canSee } from "@/lib/team/tabs";
import { cleanTitles, type TaskFile } from "@/lib/work/resources";
import { safeHref } from "@/lib/work/tasks";

const fail = (error: string) => ({ ok: false as const, error });
const removeFiles = (paths: string[]) =>
  after(() => removeStoragePaths(COMPANY_FILES_BUCKET, paths));

export type PortfolioInput = {
  name: string;
  liveUrl: string;
  repoUrl: string;
  notes: string;
  // null leaves the saved login as it is.
  login: DemoLogin | null;
  links: string;
  linkTitles: Record<string, string>;
  removeFiles: string[];
  addFiles: ChatFile[];
};

// What the page shows after a change to the files.
type FilesResult = ActionResult<{ files: TaskFile[] }>;

function refresh(id: string) {
  revalidatePath("/portfolio");
  revalidatePath(`/portfolio/${id}`);
}

async function insertFiles(item: string, files: ChatFile[]) {
  const rows = (Array.isArray(files) ? files : [])
    .slice(0, COMPANY_FILES_AT_ONCE)
    .filter((file) => companyFolder(String(file.path)) === "portfolio")
    .map((file) => ({
      item_id: item,
      path: file.path,
      name: String(file.name || "File").slice(0, 200),
      type: String(file.type ?? "").slice(0, 120),
      size: Number(file.size) || 0,
      width: Number.isFinite(file.width) ? file.width : null,
      height: Number.isFinite(file.height) ? file.height : null,
    }));
  if (!rows.length) return true;
  const supabase = await createClient();
  const { error } = await supabase.from("app_portfolio_shots").insert(rows);
  return !error;
}

async function deleteFiles(item: string, ids: string[]) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_portfolio_shots")
    .delete()
    .eq("item_id", item)
    .in("id", ids)
    .select("path");
  if (error) return false;
  removeFiles(data.map((file) => String(file.path)));
  return data.length > 0;
}

function readLink(value: unknown) {
  const text = String(value ?? "").trim();
  return text ? safeHref(text) : "";
}

export async function savePortfolio(
  id: string | null,
  input: PortfolioInput,
): Promise<ActionResult<{ id: string }>> {
  if (!(await mayChange("portfolio"))) return fail(VIEW_ONLY);
  if (id !== null && !isUuid(id)) return fail("That project was not found.");
  const name = String(input.name ?? "").trim();
  if (!name) return fail("Give the project a name.");
  if (name.length > 120) return fail("That name is too long.");
  const live = readLink(input.liveUrl);
  const repo = readLink(input.repoUrl);
  if (live === null) return fail("The live link does not look right.");
  if (repo === null) return fail("The GitHub link does not look right.");
  const notes = String(input.notes ?? "").trim();
  if (notes.length > 10000) return fail("The notes are too long.");
  const links = String(input.links ?? "");
  if (links.length > 20000) return fail("That is too many links.");
  const login = input.login && {
    email: String(input.login.email ?? ""),
    password: String(input.login.password ?? ""),
    more: String(input.login.more ?? ""),
  };
  const gone = (
    Array.isArray(input.removeFiles) ? input.removeFiles : []
  ).filter((file) => isUuid(String(file)));

  const supabase = await createClient();
  const table = supabase.from("app_portfolio");
  const row = {
    name,
    live_url: live,
    repo_url: repo,
    notes,
    links,
    link_titles: cleanTitles(input.linkTitles, null, links),
  };
  const { data, error } = await (
    id ? table.update(row).eq("id", id) : table.insert(row)
  ).select("id");
  if (error || !data.length)
    return fail("The project was not saved. Try again.");
  const item = String(data[0].id);

  const problems: string[] = [];
  if (login) {
    const { error } = await supabase.rpc("app_portfolio_login_save", {
      target: item,
      login: loginText(login),
    });
    if (error) problems.push("the demo login");
  }
  if (!(await insertFiles(item, input.addFiles)))
    problems.push("the new files");
  if (gone.length && !(await deleteFiles(item, gone)))
    problems.push("the removed files");
  refresh(item);
  return problems.length
    ? fail(`Saved, but not ${problems.join(" and ")}. Open it and try again.`)
    : { ok: true, data: { id: item } };
}

export async function savePortfolioLinks(
  id: string,
  links: string,
  linkTitles: Record<string, string>,
): Promise<ActionResult> {
  if (!(await mayChange("portfolio"))) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That project was not found.");
  const text = String(links ?? "");
  if (text.length > 20000) return fail("That is too many links.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_portfolio")
    .update({ links: text, link_titles: cleanTitles(linkTitles, null, text) })
    .eq("id", id)
    .select("id");
  if (error || !data.length) return fail("The links could not be saved.");
  refresh(id);
  return { ok: true };
}

export async function addPortfolioFiles(
  id: string,
  files: ChatFile[],
): Promise<FilesResult> {
  if (!(await mayChange("portfolio"))) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That project was not found.");
  if (!(await insertFiles(id, files)))
    return fail("The files were not added. Try again.");
  refresh(id);
  return { ok: true, data: { files: await getPortfolioFiles(id) } };
}

export async function removePortfolioFile(
  id: string,
  fileId: string,
): Promise<FilesResult> {
  if (!(await mayChange("portfolio"))) return fail(VIEW_ONLY);
  if (!isUuid(id) || !isUuid(fileId)) return fail("That file was not found.");
  if (!(await deleteFiles(id, [fileId])))
    return fail("The file was not removed. Try again.");
  refresh(id);
  return { ok: true, data: { files: await getPortfolioFiles(id) } };
}

export async function deletePortfolio(id: string): Promise<ActionResult> {
  if (!(await mayChange("portfolio"))) return fail(VIEW_ONLY);
  if (!isUuid(id)) return fail("That project was not found.");
  const supabase = await createClient();
  const { data: shots } = await supabase
    .from("app_portfolio_shots")
    .select("path")
    .eq("item_id", id);
  const { error } = await supabase.from("app_portfolio").delete().eq("id", id);
  if (error) return fail("The project was not deleted. Try again.");
  removeFiles((shots ?? []).map((shot) => String(shot.path)));
  revalidatePath("/portfolio");
  return { ok: true };
}

export async function readPortfolioLogin(
  id: string,
): Promise<ActionResult<{ login: DemoLogin }>> {
  const viewer = await getViewer();
  if (!viewer || !canSee(viewer, "portfolio") || !isUuid(id))
    return fail("The login did not open. Try again.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_portfolio_login", {
    target: id,
  });
  if (error) return fail("The login did not open. Try again.");
  return { ok: true, data: { login: readLogin(String(data ?? "")) } };
}
