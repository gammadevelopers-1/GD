import "server-only";

import { chatPhotoUrl } from "@/lib/chat/people";
import { createClient } from "@/lib/supabase/server";

// Pictures by account, for the team and clients.
export async function getFaces(accounts: (string | null)[]) {
  const wanted = [...new Set(accounts.filter((id) => id !== null))];
  if (!wanted.length) return new Map<string, string | null>();
  const supabase = await createClient();
  const { data } = await supabase.rpc("app_faces", { accounts: wanted });
  return new Map(
    ((data ?? []) as { id: string; avatar_path: string }[]).map((row) => [
      row.id,
      chatPhotoUrl(row.avatar_path),
    ]),
  );
}

export async function withFaces<T extends { addedBy: string | null }>(
  files: T[],
): Promise<(T & { addedByPhoto: string | null })[]> {
  const faces = await getFaces(files.map((file) => file.addedBy));
  return files.map((file) => ({
    ...file,
    addedByPhoto: faces.get(file.addedBy ?? "") ?? null,
  }));
}
