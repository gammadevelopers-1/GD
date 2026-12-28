import "server-only";

import type { ClientMeeting } from "@/lib/clients/meeting";
import { createClient } from "@/lib/supabase/server";

// Booked and not over: a client's own, or for the team the ones they host or run.
export async function getClientMeetings(
  projectId: string | null = null,
  until: string | null = null,
): Promise<ClientMeeting[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("app_client_meetings_next", {
    home: projectId,
    until,
  });
  if (error) throw new Error("The meetings could not be loaded.");
  return (data as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    projectId: String(row.project),
    projectName: String(row.project_name),
    title: String(row.title ?? ""),
    startsAt: String(row.starts_at),
    endsAt: String(row.ends_at),
    hostId: row.host ? String(row.host) : null,
    hostName: String(row.host_name),
    link: String(row.link ?? ""),
    note: String(row.note ?? ""),
  }));
}
