import "server-only";

import { openSecret, sealSecret } from "@/lib/credentials/crypto";
import {
  GoogleError,
  googleConfigured,
  openCalendar,
  revokeSignIn,
  type GoogleCalendar,
} from "@/lib/google/calendar";
import { adminRpc } from "@/lib/supabase/admin";

// Each interviewer's own Google Calendar (see 202701010003). The Sales
// calendar counts as Ghulam's, because it is his own Google account.

const SALES_SEAL = "sales-google-calendar";
const ownSeal = (person: string) => `calendar-login:${person}`;

type Stored = {
  source: "own" | "sales";
  email: string;
  calendarId: string;
  ciphertext: string;
  nonce: string;
  authTag: string;
  keyVersion: number;
};

async function stored(person: string) {
  const result = await adminRpc("app_calendar_secret", { person });
  return result.ok ? (result.data as Stored | null) : null;
}

export async function saveCalendarLogin(input: {
  person: string;
  outside: boolean;
  refreshToken: string;
  email: string;
}) {
  return adminRpc("app_calendar_save", {
    payload: {
      ...sealSecret(input.refreshToken, ownSeal(input.person)),
      person: input.person,
      outside: input.outside,
      email: input.email,
    },
  });
}

export async function clearCalendarLogin(person: string, actor: string | null = null) {
  const login = await stored(person);
  if (login?.source !== "own") return;
  // The Sales calendar may use the same Google account: revoking would sign
  // Sales out too, so only the stored login goes then.
  const sales = await adminRpc("app_sales_google_secret", {});
  const salesEmail = sales.ok
    ? ((sales.data as { email?: string } | null)?.email ?? "")
    : "";
  if (salesEmail.toLowerCase() !== login.email.toLowerCase()) {
    try {
      await revokeSignIn(openSecret(login, ownSeal(person)));
    } catch {}
  }
  await adminRpc("app_calendar_clear", { person }, actor);
}

export async function noteCalendarHealth(person: string, problem: string | null) {
  await adminRpc("app_calendar_health", { person, problem });
}

export function calendarProblem(error: unknown) {
  if (error instanceof GoogleError) return error.message;
  console.error("[hiring] calendar", error);
  return error instanceof Error ? error.message : "Google Calendar failed.";
}

export type InterviewerCalendar = {
  calendar: GoogleCalendar;
  email: string;
  source: "own" | "sales";
};

// The calendar an interview with this person goes on, or null when they
// have not connected one.
export async function interviewerCalendar(
  person: string,
): Promise<InterviewerCalendar | null> {
  if (!googleConfigured()) return null;
  const login = await stored(person);
  if (!login) return null;
  let token: string;
  try {
    token = openSecret(
      login,
      login.source === "own" ? ownSeal(person) : SALES_SEAL,
    );
  } catch (error) {
    // A login sealed with another key cannot be opened: as if not connected.
    console.error("[hiring] calendar key", error);
    return null;
  }
  return {
    calendar: openCalendar(token, login.calendarId),
    email: login.email,
    source: login.source,
  };
}
