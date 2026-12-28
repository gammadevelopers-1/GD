import "server-only";

import { getFiles, titlesOf } from "@/data/work";
import { readLongDoc, type Doc } from "@/lib/sales/brief";
import { createClient } from "@/lib/supabase/server";
import type { TaskFile } from "@/lib/work/resources";

export type Onboarding = {
  guide: Doc;
  // When the guide was saved last. null: nobody wrote one yet.
  savedAt: string | null;
  links: string;
  linkTitles: Record<string, string>;
  files: TaskFile[];
};

export async function getOnboarding(projectId: string): Promise<Onboarding> {
  const supabase = await createClient();
  const [{ data, error }, files] = await Promise.all([
    supabase
      .from("app_work_onboarding")
      .select("guide, links, link_titles, updated_by, updated_at")
      .eq("project_id", projectId)
      .maybeSingle(),
    getFiles({ kind: "onboarding", id: projectId }),
  ]);
  if (error) throw new Error("The onboarding could not be loaded.");
  return {
    guide: readLongDoc(data?.guide),
    savedAt: data?.updated_by ? String(data.updated_at) : null,
    links: String(data?.links ?? ""),
    linkTitles: titlesOf(data?.link_titles),
    files,
  };
}
