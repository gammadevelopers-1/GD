import "server-only";

import { requireRole } from "@/data/auth";

export function superAdminOpen() {
  return process.env.SUPER_ADMIN_OPEN?.trim() === "true";
}

export async function requireSuperAdmin() {
  if (superAdminOpen()) return;
  await requireRole(["owner"]);
}
