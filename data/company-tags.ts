import "server-only";

import { getCompanyTags } from "@/data/company";
import { cleanTag } from "@/lib/company/tags";
import { createClient } from "@/lib/supabase/server";

// Makes the tags that are new. "legal" is the same tag as "Legal".
export async function keepTags(wanted: unknown) {
  const names = (Array.isArray(wanted) ? wanted : [])
    .slice(0, 20)
    .map(cleanTag)
    .filter(Boolean);
  const { all } = await getCompanyTags();
  const kept = new Map(all.map((name) => [name.toLowerCase(), name]));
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
