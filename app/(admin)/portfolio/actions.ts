"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import type { ActionResult } from "@/app/(admin)/tasks/actions";
import { getViewer, mayChange, VIEW_ONLY } from "@/data/auth";
import type { ChatFile } from "@/lib/chat/messages";
import {
  COMPANY_FILES_AT_ONCE,
  COMPANY_FILES_BUCKET,
  companyFolder,
} from "@/lib/company/files";
import { isUuid } from "@/lib/projects/validation";
import { removeStoragePaths } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { canSee } from "@/lib/team/tabs";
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
  login: string | null;
  removeShots: string[];
  addShots: ChatFile[];
};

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
  if (repo === null) return fail("The repo link does not look right.");
  const notes = String(input.notes ?? "").trim();
  if (notes.length > 10000) return fail("The notes are too long.");
  const shots = (Array.isArray(input.addShots) ? input.addShots : [])
    .slice(0, COMPANY_FILES_AT_ONCE)
    .filter((shot) => companyFolder(String(shot.path)) === "portfolio");
  const gone = (
    Array.isArray(input.removeShots) ? input.removeShots : []
  ).filter((shot) => isUuid(String(shot)));

  const supabase = await createClient();
  const table = supabase.from("app_portfolio");
  const row = { name, live_url: live, repo_url: repo, notes };
  const { data, error } = await (
    id ? table.update(row).eq("id", id) : table.insert(row)
  ).select("id");
  if (error || !data.length)
    return fail("The project was not saved. Try again.");
  const item = String(data[0].id);

  const problems: string[] = [];
  if (input.login !== null) {
    const { error } = await supabase.rpc("app_portfolio_login_save", {
      target: item,
      login: String(input.login),
    });
    if (error) problems.push("the demo login");
  }
  if (shots.length) {
    const { error } = await supabase.from("app_portfolio_shots").insert(
      shots.map((shot) => ({
        item_id: item,
        path: shot.path,
        name: String(shot.name || "Picture").slice(0, 200),
        type: String(shot.type ?? "").slice(0, 120),
        size: Number(shot.size) || 0,
        width: Number.isFinite(shot.width) ? shot.width : null,
        height: Number.isFinite(shot.height) ? shot.height : null,
      })),
    );
    if (error) problems.push("the new screenshots");
  }
  if (gone.length) {
    const { data, error } = await supabase
      .from("app_portfolio_shots")
      .delete()
      .eq("item_id", item)
      .in("id", gone)
      .select("path");
    if (error) problems.push("the removed screenshots");
    else removeFiles(data.map((shot) => String(shot.path)));
  }
  revalidatePath("/portfolio");
  return problems.length
    ? fail(`Saved, but not ${problems.join(" and ")}. Open it and try again.`)
    : { ok: true, data: { id: item } };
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
): Promise<ActionResult<{ login: string }>> {
  const viewer = await getViewer();
  if (!viewer || !canSee(viewer, "portfolio") || !isUuid(id))
    return fail("The login did not open. Try again.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_portfolio_login", {
    target: id,
  });
  if (error) return fail("The login did not open. Try again.");
  return { ok: true, data: { login: String(data ?? "") } };
}
