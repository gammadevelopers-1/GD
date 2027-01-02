import "server-only";

// Connecting a person's own Google Calendar (for interviews). It returns
// through the Google address already registered for Sales
// (/api/sales/google/callback); a state starting with "cal." marks it (a
// Sales state is base64url, which never has a dot).

export const CALENDAR_STATE_COOKIE = "gd_my_calendar";
export const CALENDAR_STATE_PREFIX = "cal.";
// The cookie has to reach the shared callback.
export const CALENDAR_COOKIE_PATH = "/api/sales/google";

const BACK =
  /^\/(hiring|portal\/hiring)(\/[0-9a-f-]{36}){0,2}(\?tab=(interviews|guide|people|emails))?$/;

// Only our own hiring pages, so the link cannot send anyone elsewhere.
export function calendarBack(
  value: string | null | undefined,
  outside: boolean,
) {
  return value && BACK.test(value) ? value : outside ? "/portal" : "/hiring";
}

export function withResult(back: string, result: string, name = "calendar") {
  return `${back}${back.includes("?") ? "&" : "?"}${name}=${result}`;
}

// Connecting the careers mailbox (Ghulam, from the Hiring tab), through the
// same registered callback with a "mbx." state.
export const MAILBOX_STATE_COOKIE = "gd_hiring_mailbox";
export const MAILBOX_STATE_PREFIX = "mbx.";
