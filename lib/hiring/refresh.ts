import "server-only";

import { revalidatePath } from "next/cache";

// A campaign's pages, here and on the portal, with its applicants' pages.
export function refreshCampaign(id: string) {
  for (const base of ["", "/portal"]) {
    revalidatePath(`${base}/hiring/${id}`);
    revalidatePath(`${base}/hiring/[id]/[applicantId]`, "page");
  }
}
