import "server-only";

import type { Interval } from "@/lib/booking/schedule";
import type { GoogleItem } from "@/lib/sales/types";

const LOCAL = process.env.GOOGLE_API_BASE_URL?.trim().replace(/\/$/, "");
const AUTH = LOCAL
  ? `${LOCAL}/o/oauth2/v2/auth`
  : "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = LOCAL ? `${LOCAL}/token` : "https://oauth2.googleapis.com/token";
const REVOKE = LOCAL
  ? `${LOCAL}/revoke`
  : "https://oauth2.googleapis.com/revoke";
const CALENDAR = LOCAL
  ? `${LOCAL}/calendar/v3`
  : "https://www.googleapis.com/calendar/v3";

const EVENTS_SCOPE = "https://www.googleapis.com/auth/calendar.events";
const BUSY_SCOPE = "https://www.googleapis.com/auth/calendar.freebusy";
export const CALENDAR_SCOPES = [EVENTS_SCOPE, BUSY_SCOPE];

export class GoogleError extends Error {
  constructor(
    message: string,
    readonly status = 0,
    readonly signedOut = false,
  ) {
    super(message);
  }
}

type GoogleListed = {
  id: string;
  status?: string;
  summary?: string;
  visibility?: string;
  transparency?: string;
  htmlLink?: string;
  hangoutLink?: string;
  organizer?: { self?: boolean };
  guestsCanModify?: boolean;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: { email?: string; self?: boolean; resource?: boolean }[];
};

export type GoogleEvent = {
  id: string;
  summary?: string;
  status?: string;
  htmlLink?: string;
  hangoutLink?: string;
  visibility?: string;
  organizer?: { self?: boolean };
  guestsCanModify?: boolean;
  start?: { dateTime?: string; date?: string; timeZone?: string };
  end?: { dateTime?: string; date?: string; timeZone?: string };
  attendees?: { email?: string }[];
};

export const isHidden = (event: { visibility?: string }) =>
  event.visibility === "private" || event.visibility === "confidential";

export const GOOGLE_API_BASE = LOCAL;

export const canMoveEvent = (
  event: Pick<
    GoogleEvent,
    "visibility" | "organizer" | "guestsCanModify" | "start" | "end"
  >,
) =>
  !isHidden(event) &&
  Boolean(event.start?.dateTime && event.end?.dateTime) &&
  Boolean(event.organizer?.self || event.guestsCanModify);

function credentials() {
  const id = process.env.GOOGLE_CLIENT_ID?.trim();
  const secret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}

export function googleConfigured() {
  return credentials() !== null;
}

export function googleSignInUrl(
  redirectUri: string,
  state: string,
  scopes: string[] = CALENDAR_SCOPES,
  loginHint?: string,
) {
  const keys = credentials();
  if (!keys) return null;
  const url = new URL(AUTH);
  url.search = new URLSearchParams({
    client_id: keys.id,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: `openid email ${scopes.join(" ")}`,
    ...(loginHint ? { login_hint: loginHint } : null),
    access_type: "offline",
    prompt: "consent",
    state,
  }).toString();
  return url.href;
}

async function askForToken(fields: Record<string, string>) {
  const keys = credentials();
  if (!keys) throw new GoogleError("The Google keys are not set.");
  const response = await fetch(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: keys.id,
      client_secret: keys.secret,
      ...fields,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  }).catch(() => {
    throw new GoogleError("Google did not answer.");
  });
  const data = (await response.json().catch(() => null)) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    id_token?: string;
    scope?: string;
    error?: string;
  } | null;
  if (!response.ok || !data?.access_token) {
    const signedOut = data?.error === "invalid_grant";
    throw new GoogleError(
      signedOut
        ? "Google signed this account out. Connect it again."
        : `Google refused the sign in (${data?.error ?? response.status}).`,
      response.status,
      signedOut,
    );
  }
  return data;
}

export async function finishSignIn(
  code: string,
  redirectUri: string,
  scopes: string[] = CALENDAR_SCOPES,
) {
  const data = await askForToken({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  });
  if (!data.refresh_token || !data.id_token)
    throw new GoogleError("Google did not give lasting access. Try again.");
  if (
    data.scope &&
    !scopes.every((scope) => data.scope?.split(" ").includes(scope))
  )
    throw new GoogleError(
      scopes === CALENDAR_SCOPES
        ? "Tick both calendar boxes on the Google page."
        : "Tick every box on the Google page.",
    );
  const claims = JSON.parse(
    Buffer.from(data.id_token.split(".")[1], "base64url").toString("utf8"),
  ) as { email?: string };
  return {
    refreshToken: data.refresh_token,
    email: claims.email ?? "Google account",
  };
}

export async function revokeSignIn(refreshToken: string) {
  await fetch(REVOKE, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token: refreshToken }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
}

// One short-lived token per login (the Sales calendar, each interviewer's
// calendar, the careers mailbox), reused until it is about to expire.
const cached = new Map<string, { token: string; until: number }>();

export async function googleAccessToken(refreshToken: string) {
  const found = cached.get(refreshToken);
  if (found && found.until > Date.now()) return found.token;
  const data = await askForToken({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  const token = data.access_token as string;
  cached.set(refreshToken, {
    token,
    until: Date.now() + ((data.expires_in ?? 3600) - 120) * 1000,
  });
  return token;
}

export const forgetAccessToken = (refreshToken: string) =>
  cached.delete(refreshToken);

const accessToken = googleAccessToken;

export function openCalendar(refreshToken: string, calendarId: string) {
  const events = `/calendars/${encodeURIComponent(calendarId)}/events`;

  async function call<T>(method: string, path: string, body?: unknown) {
    const token = await accessToken(refreshToken);
    const response = await fetch(`${CALENDAR}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    }).catch(() => {
      throw new GoogleError("Google Calendar did not answer.");
    });
    if (response.status === 204) return null as T;
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 401) forgetAccessToken(refreshToken);
      throw new GoogleError(
        data?.error?.message ?? `Google Calendar error ${response.status}`,
        response.status,
        response.status === 401,
      );
    }
    return data as T;
  }

  return {
    async busy(from: string, to: string): Promise<Interval[]> {
      const data = await call<{
        calendars?: Record<
          string,
          { busy?: { start: string; end: string }[]; errors?: unknown[] }
        >;
      }>("POST", "/freeBusy", {
        timeMin: from,
        timeMax: to,
        items: [{ id: calendarId }],
      });
      const found = Object.values(data.calendars ?? {})[0];
      if (!found || found.errors?.length)
        throw new GoogleError("This Google calendar could not be read.");
      return (found.busy ?? []).map((slot) => ({
        startsAt: new Date(slot.start).toISOString(),
        endsAt: new Date(slot.end).toISOString(),
      }));
    },
    async list(from: string, to: string): Promise<GoogleItem[]> {
      const query = new URLSearchParams({
        timeMin: from,
        timeMax: to,
        singleEvents: "true",
        orderBy: "startTime",
        maxResults: "1000",
      });
      const data = await call<{ items?: GoogleListed[] }>(
        "GET",
        `${events}?${query}`,
      );
      return (data.items ?? []).flatMap((item) => {
        const startsAt = item.start?.dateTime ?? item.start?.date;
        const endsAt = item.end?.dateTime ?? item.end?.date;
        if (item.status === "cancelled" || !startsAt || !endsAt) return [];
        const allDay = !item.start?.dateTime;
        const hidden = isHidden(item);
        return [
          {
            id: item.id,
            title: (!hidden && item.summary?.trim()) || "Busy",
            startsAt: allDay ? startsAt : new Date(startsAt).toISOString(),
            endsAt: allDay ? endsAt : new Date(endsAt).toISOString(),
            allDay,
            free: item.transparency === "transparent",
            link: item.htmlLink ?? null,
            meetUrl: (!hidden && item.hangoutLink) || null,
            canMove: canMoveEvent(item),
            hidden,
            guests: hidden
              ? []
              : (item.attendees ?? []).flatMap((guest) =>
                  guest.email && !guest.self && !guest.resource
                    ? [guest.email.toLowerCase()]
                    : [],
                ),
          },
        ];
      });
    },
    async find(id: string) {
      try {
        return await call<GoogleEvent>("GET", `${events}/${id}`);
      } catch (error) {
        if (
          error instanceof GoogleError &&
          (error.status === 404 || error.status === 410)
        )
          return null;
        throw error;
      }
    },
    create: (event: Record<string, unknown>) =>
      call<GoogleEvent>(
        "POST",
        `${events}?conferenceDataVersion=1&sendUpdates=all`,
        event,
      ),
    change: (id: string, event: Record<string, unknown>) =>
      call<GoogleEvent>(
        "PATCH",
        `${events}/${id}?conferenceDataVersion=1&sendUpdates=all`,
        event,
      ),
    async remove(id: string) {
      try {
        await call("DELETE", `${events}/${id}?sendUpdates=all`);
      } catch (error) {
        if (
          error instanceof GoogleError &&
          (error.status === 404 || error.status === 410)
        )
          return;
        throw error;
      }
    },
  };
}

export type GoogleCalendar = ReturnType<typeof openCalendar>;
