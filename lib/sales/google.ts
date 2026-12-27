import "server-only";

import { after } from "next/server";

import { openSecret, sealSecret } from "@/lib/credentials/crypto";
import {
  canMoveEvent,
  GoogleError,
  googleConfigured,
  isHidden,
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
    after(() => noteHealth(null));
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

const ownId = (call: Pick<Call, "id">) => call.id.replaceAll("-", "");

// A linked meeting keeps the id Google gave its event.
export const eventId = (call: Pick<Call, "id" | "googleEventId">) =>
  call.googleEventId ?? ownId(call);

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
    summary:
      call.title ||
      (shared
        ? `${call.name} and ${site.name}`
        : `Meeting with ${call.name}${call.company ? `, ${call.company}` : ""}`),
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

export type PushResult = {
  ok: boolean;
  meetUrl: string | null;
  problem: string | null;
  refused: string | null;
};

const NOT_CONNECTED = "Google Calendar is not connected.";

export async function pushCall(
  call: Call,
  origin: string | null,
  timezone: string,
  open?: GoogleCalendar | null,
): Promise<PushResult> {
  const calendar = open === undefined ? await hostCalendar() : open;
  if (!calendar)
    return {
      ok: false,
      meetUrl: call.meetUrl,
      problem: NOT_CONNECTED,
      refused: null,
    };
  let id = eventId(call);

  try {
    let there = await calendar.find(id);
    if (call.linked && there && there.status !== "cancelled") {
      // Only the time changes, the rest of their event stays.
      const saved = await calendar.change(id, {
        start: {
          dateTime: call.startsAt,
          timeZone: there.start?.timeZone ?? timezone,
        },
        end: {
          dateTime: call.endsAt,
          timeZone: there.end?.timeZone ?? timezone,
        },
      });
      await saveSync(call, { state: "synced", event: saved });
      return {
        ok: true,
        meetUrl: saved.hangoutLink ?? call.meetUrl,
        problem: null,
        refused: null,
      };
    }
    if (call.linked) {
      id = ownId(call);
      there = await calendar.find(id);
    }
    const guests = there?.attendees ?? [];
    const adding = Boolean(
      call.email &&
      !guests.some(
        (guest) => guest.email?.toLowerCase() === call.email?.toLowerCase(),
      ),
    );
    const send = (attendees: typeof guests) => {
      const event = {
        ...eventFor(call, origin, timezone, attendees.length > 0),
        attendees,
      };
      return there
        ? calendar.change(id, { ...event, status: "confirmed" })
        : calendar.create({
            ...event,
            id,
            conferenceData: {
              createRequest: {
                requestId: call.id,
                conferenceSolutionKey: { type: "hangoutsMeet" },
              },
            },
          });
    };

    let saved: GoogleEvent;
    let refused: string | null = null;
    try {
      saved = await send(
        adding ? [...guests, { email: call.email as string }] : guests,
      );
    } catch (error) {
      if (!adding || !(error instanceof GoogleError) || error.status !== 400)
        throw error;
      saved = await send(guests);
      refused = call.email;
    }
    await saveSync(call, { state: "synced", event: saved });
    return {
      ok: true,
      meetUrl: saved.hangoutLink ?? call.meetUrl,
      problem: null,
      refused,
    };
  } catch (error) {
    const problem = problemOf(error);
    await saveSync(call, { state: "failed", error: problem });
    return { ok: false, meetUrl: call.meetUrl, problem, refused: null };
  }
}

export async function dropCall(
  call: Call,
): Promise<{ ok: boolean; problem: string | null }> {
  if (call.syncState === "off") return { ok: true, problem: null };
  const calendar = await hostCalendar();
  if (!calendar) return { ok: false, problem: NOT_CONNECTED };
  try {
    await calendar.remove(eventId(call));
    return { ok: true, problem: null };
  } catch (error) {
    const problem = problemOf(error);
    await noteHealth(problem);
    return { ok: false, problem };
  }
}

const EVENT_GONE = "That event is no longer in Google Calendar.";

export async function eventsToLink(from: string, to: string) {
  const calendar = await hostCalendar();
  if (!calendar) return { ok: false as const, problem: NOT_CONNECTED };
  try {
    const events = await calendar.list(from, to);
    return {
      ok: true as const,
      events: events.filter(
        (event) => !event.allDay && !event.hidden && event.link,
      ),
    };
  } catch (error) {
    return { ok: false as const, problem: problemOf(error) };
  }
}

export async function eventToLink(id: string) {
  const calendar = await hostCalendar();
  if (!calendar) return { ok: false as const, problem: NOT_CONNECTED };
  try {
    const event = await calendar.find(id);
    const startsAt = event?.start?.dateTime;
    const endsAt = event?.end?.dateTime;
    if (!event || event.status === "cancelled" || !startsAt || !endsAt)
      return { ok: false as const, problem: EVENT_GONE };
    if (isHidden(event))
      return {
        ok: false as const,
        problem: "That event is private, so it can't be linked.",
      };
    return {
      ok: true as const,
      event: {
        eventId: event.id,
        title: event.summary ?? "",
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
        link: event.htmlLink ?? null,
        meetUrl: event.hangoutLink ?? null,
      },
    };
  } catch (error) {
    return { ok: false as const, problem: problemOf(error) };
  }
}

export async function findEvent(id: string) {
  const calendar = await hostCalendar();
  if (!calendar) return { ok: false as const, problem: NOT_CONNECTED };
  try {
    const event = await calendar.find(id);
    const startsAt = event?.start?.dateTime;
    const endsAt = event?.end?.dateTime;
    if (!event || event.status === "cancelled" || !startsAt || !endsAt)
      return { ok: false as const, problem: EVENT_GONE };
    if (!canMoveEvent(event))
      return {
        ok: false as const,
        problem: "Only the person who made this event can move it.",
      };
    return {
      ok: true as const,
      startsAt: new Date(startsAt).toISOString(),
      endsAt: new Date(endsAt).toISOString(),
      move: (to: { startsAt: string; endsAt: string }, timezone: string) =>
        calendar.change(id, {
          start: {
            dateTime: to.startsAt,
            timeZone: event.start?.timeZone ?? timezone,
          },
          end: {
            dateTime: to.endsAt,
            timeZone: event.end?.timeZone ?? timezone,
          },
        }),
    };
  } catch (error) {
    return { ok: false as const, problem: problemOf(error) };
  }
}

export type SyncChange =
  | { kind: "pushed"; result: PushResult }
  | { kind: "moved"; startsAt: string; endsAt: string }
  | { kind: "deleted" };

const sameTime = (a: string, b: string | undefined) =>
  Boolean(b) && new Date(a).getTime() === new Date(b as string).getTime();

export async function syncCalls(
  origin: string | null,
  tell?: (call: Call, change: SyncChange, timezone: string) => Promise<void>,
) {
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
      if (!event && !call.linked) {
        const result = await pushCall(call, origin, timezone, calendar);
        await tell?.(call, { kind: "pushed", result }, timezone);
        summary.pushed += 1;
        continue;
      }
      const deleted = !event || event.status === "cancelled";
      const start = event?.start?.dateTime;
      const end = event?.end?.dateTime;
      if (
        !deleted &&
        (!start ||
          !end ||
          (sameTime(call.startsAt, start) && sameTime(call.endsAt, end)))
      )
        continue;
      const changed = await adminRpc("app_sales_changed_in_google", {
        target: call.id,
        slot_start: deleted ? null : start,
        slot_end: deleted ? null : end,
      });
      if (changed.ok)
        await tell?.(
          call,
          deleted || !start || !end
            ? { kind: "deleted" }
            : { kind: "moved", startsAt: start, endsAt: end },
          timezone,
        );
      summary.changed += 1;
    }
    await noteHealth(null);
  } catch (error) {
    summary.problem = problemOf(error);
    await noteHealth(summary.problem);
  }
  return summary;
}
