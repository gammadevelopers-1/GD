import "server-only";

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

const AVATARS_BUCKET = "app-avatars";
const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
const IMAGE_MIME = ["image/png", "image/jpeg", "image/webp"];

// Puts the picture in the account's own folder, then save() points the account at it.
export async function saveAvatar(
  supabase: SupabaseClient,
  account: string,
  file: FormDataEntryValue | null,
  save: (path: string) => PromiseLike<{ error: { message: string } | null }>,
): Promise<string | null> {
  if (!(file instanceof File) || !file.size) return "Choose an image first.";
  if (file.size > AVATAR_MAX_BYTES) return "Pictures can be up to 2MB.";
  if (!IMAGE_MIME.includes(file.type)) return "Use a PNG, JPEG or WebP image.";

  const extension = file.type.split("/")[1]?.replace("jpeg", "jpg") ?? "png";
  const path = `${account}/${randomUUID()}.${extension}`;
  const bucket = supabase.storage.from(AVATARS_BUCKET);
  const { error: uploadError } = await bucket.upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (uploadError) return "That picture was not uploaded.";

  const { error } = await save(path);
  if (!error) return null;
  await bucket.remove([path]);
  return error.message;
}
