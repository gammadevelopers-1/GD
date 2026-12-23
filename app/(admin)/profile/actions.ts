"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireViewer } from "@/data/auth";
import { isPassword } from "@/lib/auth/check-password";
import { withoutSpaces } from "@/lib/auth/spaces";
import { adminConfigured, adminRpc, setAuthEmail } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isEmail, NAME_MAX } from "@/lib/team/records";
import {
  type SimpleFormState,
  formError,
  formSuccess,
} from "@/lib/projects/form-state";

const AVATARS_BUCKET = "app-avatars";
const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
const IMAGE_MIME = ["image/png", "image/jpeg", "image/webp"];

function refresh() {
  revalidatePath("/profile");
  revalidatePath("/", "layout");
}

export async function saveMyName(
  firstName: string,
  lastName: string,
): Promise<SimpleFormState> {
  await requireViewer();
  const first = String(firstName).trim();
  const last = String(lastName).trim();
  if (!first) return formError("Enter your first name.");
  if (first.length > NAME_MAX || last.length > NAME_MAX)
    return formError(`Keep each name under ${NAME_MAX} letters.`);

  const supabase = await createClient();
  const { error } = await supabase.rpc("app_update_my_name", {
    new_first: first,
    new_last: last,
  });
  if (error) return formError("Your name was not saved. Try again.");

  refresh();
  return formSuccess("Name saved");
}

export async function changeMyEmail(
  _state: SimpleFormState,
  formData: FormData,
): Promise<SimpleFormState> {
  const viewer = await requireViewer();
  const email = withoutSpaces(formData.get("email")).toLowerCase();
  const password = withoutSpaces(formData.get("current"));

  if (!isEmail(email)) return formError("That email is not right.");
  if (email === viewer.email.toLowerCase())
    return formError("That is already your email.");
  if (!password) return formError("Enter your password.");
  if (!adminConfigured())
    return formError("Changing the email is not set up on the server yet.");
  if (!(await isPassword(viewer.email, password)))
    return formError("Your password is not right.");

  const saved = await adminRpc("app_change_email", {
    target: viewer.id,
    address: email,
  });
  if (!saved.ok) return formError(saved.message);

  const changed = await setAuthEmail(viewer.id, email);
  if (!changed.ok) {
    await adminRpc("app_change_email", {
      target: viewer.id,
      address: viewer.email,
    });
    return formError("That email was not accepted. Nothing was changed.");
  }

  const supabase = await createClient();
  await supabase.auth.refreshSession();
  refresh();
  return formSuccess(`Email changed. Sign in with ${email} from now on.`);
}

export async function saveMyAvatar(
  _state: SimpleFormState,
  formData: FormData,
): Promise<SimpleFormState> {
  const viewer = await requireViewer();
  const file = formData.get("avatar");
  if (!(file instanceof File) || !file.size)
    return formError("Choose an image first.");
  if (file.size > AVATAR_MAX_BYTES)
    return formError("Pictures can be up to 2MB.");
  if (!IMAGE_MIME.includes(file.type))
    return formError("Use a PNG, JPEG or WebP image.");

  const extension = file.type.split("/")[1]?.replace("jpeg", "jpg") ?? "png";
  const path = `${viewer.id}/${randomUUID()}.${extension}`;
  const supabase = await createClient();
  const { error: uploadError } = await supabase.storage
    .from(AVATARS_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (uploadError) return formError("That picture was not uploaded.");

  const { error } = await supabase.rpc("app_update_my_avatar", {
    new_avatar_path: path,
  });
  if (error) {
    await supabase.storage.from(AVATARS_BUCKET).remove([path]);
    return formError(error.message);
  }

  refresh();
  return formSuccess("Picture updated");
}
