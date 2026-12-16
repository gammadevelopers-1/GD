import "server-only";

import { openSecret, sealSecret } from "@/lib/credentials/crypto";
import {
  GoogleError,
  googleConfigured,
  openCalendar,
  revokeSignIn,
  type GoogleCalendar,
  type GoogleEvent,
} from "@/lib/google/calendar";
import { docText, readDoc } from "@/lib/sales/brief";
import { roleAtCompany } from "@/lib/sales/stages";
import type { Call } from "@/lib/sales/types";
import { site } from "@/lib/content/site";
import { adminRpc } from "@/lib/supabase/admin";

const SEAL_ID = "sales-google-calendar";

type StoredLogin = {
  email: string | null;
  calendarId: string;
  ciphertext: string;
  nonce: string;
  authTag: string;
  keyVersion: number;
};

async function storedLogin() {
  const result = await adminRpc("app_sales_google_secret", {});
  return result.ok ? (result.data as StoredLogin | null) : null;
}

export async function hostInbox() {
  const login = await storedLogin();
  return login?.email ?? null;
}

export async function saveGoogleLogin(input: {
  refreshToken: string;
  email: string;
  connectedBy: string;
}) {
  return adminRpc("app_sales_google_save", {
    payload: {
      ...sealSecret(input.refreshToken, SEAL_ID),
      email: input.email,
      connectedBy: input.connectedBy,
    },
  });
}

export async function removeGoogleLogin() {
  const login = await storedLogin();
  if (login) {
    try {
      await revokeSignIn(openSecret(login, SEAL_ID));
    } catch {}
  }
  return adminRpc("app_sales_google_clear", {});
}

async function noteHealth(problem: string | null) {
  await adminRpc("app_sales_google_health", { problem });
}

export function problemOf(error: unknown) {
  if (error instanceof GoogleError) return error.message;
  console.error("[sales] google", error);
  return error instanceof Error ? error.message : "Google Calendar failed.";
}

export async function hostCalendar(): Promise<GoogleCalendar | null> {
  if (!googleConfigured()) return null;
  const login = await storedLogin();
  if (!login) return null;
  try {
    return openCalendar(openSecret(login, SEAL_ID), login.calendarId);
  } catch (error) {
    await noteHealth(problemOf(error));
    return null;
  }
}

export async function googleBusy(from: string, to: string) {
  const calendar = await hostCalendar();
  if (!calendar) return { connected: false as const };
  try {
    const busy = await calendar.busy(from, to);
    await noteHealth(null);
    return { connected: true as const, ok: true as const, busy };
  } catch (error) {
    const problem = problemOf(error);
    await noteHealth(problem);
    return { connected: true as const, ok: false as const, problem };
  }
}

export async function googleEvents(from: string, to: string) {
  const calendar = await hostCalendar();
  if (!calendar) return { connected: false as const, events: [], busy: [] };
  try {
    const events = await calendar.list(from, to);
    await noteHealth(null);
    return { connected: true as const, events, busy: [] };
  } catch {
    const google = await googleBusy(from, to);
    return {
      connected: true as const,
      events: [],
      busy: google.connected && google.ok ? google.busy : [],
    };
  }
}

export const eventId = (call: Pick<Call, "id">) => call.id.replaceAll("-", "");

function eventFor(
  call: Call,
  origin: string | null,
  timezone: string,
  shared: boolean,
) {
  const page = origin ? `${origin}/sales/meetings/${call.id}` : null;
  const person = origin ? `${origin}/sales/people/${call.personId}` : null;
  const inside = [
    roleAtCompany(call.context),
    docText(readDoc(call.brief)),
    page && `Context and notes: ${page}`,
    person && `Person page: ${person}`,
    call.context.linkedinUrl && `LinkedIn: ${call.context.linkedinUrl}`,
  ];
  return {
    summary: shared
      ? `${call.name} and ${site.name}`
      : `Meeting with ${call.name}${call.company ? `, ${call.company}` : ""}`,
    description: shared
      ? `Meeting with ${site.name}.`
      : inside.filter(Boolean).join("\n\n"),
    start: { dateTime: call.startsAt, timeZone: timezone },
    end: { dateTime: call.endsAt, timeZone: timezone },
    ...(page?.startsWith("https://")
      ? { source: { title: "Open in the portal", url: page } }
      : null),
  };
}

async function saveSync(
  call: Call,
  payload: {
    state: "synced" | "failed";
    event?: GoogleEvent;
    error?: string;
  },
) {
  await adminRpc("app_sales_synced", {
    target: call.id,
    payload: {
      state: payload.state,
      error: payload.error ?? null,
      eventId: payload.event?.id ?? null,
      link: payload.event?.htmlLink ?? null,
      meetUrl: payload.event?.hangoutLink ?? null,
    },
  });
}

export async function pushCall(
  call: Call,
  origin: string | null,
  timezone: string,
  open?: GoogleCalendar | null,
): Promise<{ meetUrl: string | null }> {
  const calendar = open === undefined ? await hostCalendar() : open;
  if (!calendar) return { meetUrl: call.meetUrl };
  const id = eventId(call);

  try {
    const there = await calendar.find(id);
    const guests = there?.attendees ?? [];
    const invited = guests.some(
      (guest) => guest.email?.toLowerCase() === call.email?.toLowerCase(),
    );
    if (call.email && !invited) guests.push({ email: call.email });
    const event = {
      ...eventFor(call, origin, timezone, guests.length > 0),
      attendees: guests,
    };
    const saved = there
      ? await calendar.change(id, { ...event, status: "confirmed" })
      : await calendar.create({
          ...event,
          id,
          conferenceData: {
            createRequest: {
              requestId: call.id,
              conferenceSolutionKey: { type: "hangoutsMeet" },
            },
          },
        });
    await saveSync(call, { state: "synced", event: saved });
    return { meetUrl: saved.hangoutLink ?? call.meetUrl };
  } catch (error) {
    await saveSync(call, { state: "failed", error: problemOf(error) });
    return { meetUrl: call.meetUrl };
  }
}

export async function dropCall(call: Call) {
  if (call.syncState === "off") return;
  const calendar = await hostCalendar();
  if (!calendar) return;
  try {
    await calendar.remove(eventId(call));
  } catch (error) {
    await noteHealth(problemOf(error));
  }
}

const sameTime = (a: string, b: string | undefined) =>
  Boolean(b) && new Date(a).getTime() === new Date(b as string).getTime();

export async function syncCalls(origin: string | null) {
  const summary = { pushed: 0, changed: 0, problem: null as string | null };
  const calendar = await hostCalendar();
  if (!calendar) return summary;

  const result = await adminRpc("app_sales_to_sync", {});
  if (!result.ok) return { ...summary, problem: result.message };

  const { timezone, calls } = result.data as {
    timezone: string;
    calls: Call[];
  };
  try {
    for (const call of calls.slice(0, 60)) {
      const event =
        call.syncState === "synced" ? await calendar.find(eventId(call)) : null;
      if (!event) {
        await pushCall(call, origin, timezone, calendar);
        summary.pushed += 1;
        continue;
      }
      const deleted = event.status === "cancelled";
      const start = event.start?.dateTime;
      const end = event.end?.dateTime;
      if (
        !deleted &&
        (!start ||
          !end ||
          (sameTime(call.startsAt, start) && sameTime(call.endsAt, end)))
      )
        continue;
      await adminRpc("app_sales_changed_in_google", {
        target: call.id,
        slot_start: deleted ? null : start,
        slot_end: deleted ? null : end,
      });
      summary.changed += 1;
    }
    await noteHealth(null);
  } catch (error) {
    summary.problem = problemOf(error);
    await noteHealth(summary.problem);
  }
  return summary;
}
