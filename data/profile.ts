import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Viewer } from "@/data/auth";

export type MyProfile = {
  firstName: string;
  lastName: string;
  email: string;
  avatarUrl: string | null;
  initials: string;
};

export const getMyProfile = cache(
  async (viewer: Viewer): Promise<MyProfile | null> => {
    const supabase = await createClient();
    const { data } = await supabase
      .from("app_profiles")
      .select("first_name, last_name")
      .eq("id", viewer.id)
      .maybeSingle();
    if (!data) return null;

    return {
      firstName: String(data.first_name),
      lastName: String(data.last_name),
      email: viewer.email,
      avatarUrl: viewer.avatarPath ? photoUrl(viewer.avatarPath) : null,
      initials: viewer.initials,
    };
  },
);

export const photoUrl = (path: string) =>
  `/api/chat/photo?${new URLSearchParams({ path })}`;
