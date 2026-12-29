import "server-only";

import { getSignedFiles } from "@/data/contracts";
import { getChatter } from "@/data/team-chat";
import { CONTRACT_BUCKET } from "@/lib/contracts/contract";
import { signStoragePaths } from "@/lib/supabase/admin";

// Sends the browser to the file, with a link that works for one minute.
export async function openSignedFile(
  revisionId: string,
  which: "signed" | "evidence",
) {
  if (!(await getChatter()))
    return new Response("Sign in first.", { status: 401 });
  const path = (await getSignedFiles(revisionId))?.[which];
  const url = path
    ? (await signStoragePaths(CONTRACT_BUCKET, [path], 60))[path]
    : null;
  if (!url) return new Response("Not found.", { status: 404 });
  return new Response(null, {
    status: 302,
    headers: { Location: url, "Cache-Control": "private, no-store" },
  });
}
