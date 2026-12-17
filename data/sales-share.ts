import "server-only";

import { cache } from "react";

import type { SharedBrief, SharedNotes } from "@/lib/sales/types";
import { adminRpc } from "@/lib/supabase/admin";

const TOKEN = /^[0-9a-f]{64}$/;

export const getSharedBrief = cache(
  async (token: string): Promise<SharedBrief | null> => {
    if (!TOKEN.test(token)) return null;
    const result = await adminRpc("app_sales_shared_brief", { token });
    if (!result.ok) {
      console.error("[sales] shared brief", result.message);
      throw new Error("The meeting did not load.");
    }
    return (result.data as SharedBrief | null) ?? null;
  },
);

export const getSharedNotes = cache(
  async (token: string): Promise<SharedNotes | null> => {
    if (!TOKEN.test(token)) return null;
    const result = await adminRpc("app_sales_shared_notes", { token });
    if (!result.ok) {
      console.error("[sales] shared notes", result.message);
      throw new Error("The notes did not load.");
    }
    return (result.data as SharedNotes | null) ?? null;
  },
);
